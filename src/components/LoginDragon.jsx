import React, { useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import '../login-dragon.css';
import { motionReduced, onMotionChange } from '../motion.js';

// The ghost-dragon that perches behind the login card: a rigged Meshy drake in obsidian
// with glowing cyan eyes/cracks and a blue-cyan arcane orb whose core is a white->brand
// (#bb86fc, the logo colour) gradient. It watches the cursor, breathes, flaps a wing on
// click, and shakes its head "no" on a wrong password (parent calls .shake()). Decorative
// and aria-hidden; a static poster covers prefers-reduced-motion and the load. All the
// numbers below were dialled on the live prototype and are frozen here.
const DIR = (import.meta.env.BASE_URL || '/') + 'dragon/';

// frozen tuning
const ROT = -0.54;                       // model.rotation.y -- faces the camera
const BODY = [0x2c / 255 * 0.34, 0x32 / 255 * 0.34, 0x3b / 255 * 0.34]; // obsidian multiplier (brightness 0.34)
const FEAT = 1.65;                       // eyes/cracks emissive
const ORB_EMIT = 2.2;                    // orb glow strength
const FLAP = 0.12;                       // idle wing amplitude
const WINGSPAN = 1.45;                    // >1 grows the wings; scaled onto the wing-root bones
const PERCH = 0.61, ZOOM = 0.70;         // framing
const IDLE_FPS = 30;                     // at rest only slow sines move: half rate is indistinguishable
const ACTIVE_S = 1.5;                    // full rate this long after a pointer move (head easing settles)
const ORB = new THREE.Vector3(0.29, 1.02, 0.52); // orb centre (object space)
const ORB_R = 0.15;
const ORB_PULSE_S = 2.6;                 // orb glow period -- matches the login input focus orbit
const WINGS = ['Bone_028', 'Bone_029', 'Bone_030', 'Bone_031']; // the upper-back pair + tips
const HEAD_BONE = 'Bone_032';
const ORB_BLUE = 'vec3(0.36,0.52,1.0)';  // orb glow colour in the shader (blends toward cyan)
// Covering the eyes on a password field: CCD IK swings the raised open paw (upper arm +
// forearm) so the wrist lands beside the muzzle, then the wrist turns the fingers across
// the eyes. The head dips and the eye glow dims. The orb paw is the other arm, never moves.
const PAW_ARM = ['Bone_042', 'Bone_041'];  // upper arm, forearm
const PAW_WRIST = 'Bone_040';
const PAW_PALM = 'Bone_039';             // its children are the four finger roots
const EYE = [0, 0.02, 0];                // midpoint between the eyes, in head-bone space (dialled with markers)
const PAW_FWD = 0.08;                    // the paw rides this far in front of the eyes, on the camera ray
const WRIST_SIDE = 0.05;                 // wrist sits this far to the paw's side of the eyes
const FINGER_DROP = 0.05;                // fingers point across the face, tilted down this much
const COVER_TAU = 0.15;                  // seconds; time constant of the approach to the cover pose (~0.45 s to settle)
const COVER_DIP = 0.22;                  // head pitch down while covered

// `live` false = poster only, no WebGL. The overlay passes it off during the session
// probe, so a player bound for the roster never pays for a GLB load + shader compile
// that is torn down a moment later.
const LoginDragon = forwardRef(function LoginDragon({ live = true }, ref) {
  const hostRef = useRef(null);
  const posterRef = useRef(null);
  const api = useRef({ shake() {}, cover() {} });   // set once the scene is live
  useImperativeHandle(ref, () => ({
    shake: () => api.current.shake(),
    cover: on => api.current.cover(on),
  }), []);

  useEffect(() => {
    if (!live) return;
    if (motionReduced()) return; // poster stays, no WebGL (system setting or the client switch)
    const host = hostRef.current;
    if (!host) return;
    let raf = 0, renderer = null, disposed = false, dressed = false;

    try {
      let W = host.clientWidth, H = host.clientHeight;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(W, H);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.setClearColor(0x000000, 0);      // transparent -> no box around the dragon
      // No CSS filter on the canvas: a filter over a canvas that changes every frame is
      // re-run every frame and starves the terminal beside the overlay. The cyan glow
      // is the static .ld-glow pool plus the shader rim light.
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, W / H, 0.1, 100);
      camera.position.set(0, 0, 7); camera.lookAt(0, 0, 0);
      let modelSize = null;
      function fitView() {
        if (!modelSize) return;
        const aspect = host.clientWidth / host.clientHeight;
        const vfov = THREE.MathUtils.degToRad(camera.fov);
        const fitH = (modelSize.y * 0.60) / Math.tan(vfov / 2);
        const fitW = (modelSize.x / 2) / (Math.tan(vfov / 2) * aspect);
        const dist = Math.max(fitH, fitW * 0.9) * ZOOM;
        const cy = modelSize.y * PERCH;
        camera.position.set(0, cy, dist); camera.lookAt(0, cy, 0);
        camera.aspect = aspect; camera.updateProjectionMatrix();
      }

      scene.add(new THREE.AmbientLight(0x233040, 0.55));
      const key = new THREE.DirectionalLight(0xbcc6e0, 0.6); key.position.set(-3, 2.5, 4); scene.add(key);
      const rim = new THREE.DirectionalLight(0x39d6ff, 1.3); rim.position.set(2.5, 3, -4); scene.add(rim);
      const under = new THREE.DirectionalLight(0x2a6f9f, 0.35); under.position.set(0, -2, 3); scene.add(under);

      const root = new THREE.Group(); scene.add(root);
      const meshMats = [];
      let head = null;
      let orbLight = null, orbSprite = null, orbBase = 0;   // set once the orb is built; pulsed in animate()
      const rest = new WeakMap();
      const flapBones = {};
      let paw = null, wrist = null, palm = null;   // the eye-covering paw

      // same-origin PNG textures (never depend on the GLB's blob: URLs)
      const texLoader = new THREE.TextureLoader();
      const setTex = (file, srgb, apply) => texLoader.load(DIR + file, tx => {
        tx.flipY = false;
        tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tx.needsUpdate = true;
        for (const m of meshMats) { apply(m, tx); m.needsUpdate = true; }
      });

      new GLTFLoader().load(DIR + 'dragon.glb', gltf => {
        if (disposed) return;
        try {
          const model = gltf.scene;
          model.traverse(o => {
            if (o.isMesh && o.material) {
              o.frustumCulled = false;
              const m = o.material;
              m.emissiveMap = m.map || null;
              m.emissive = m.map ? new THREE.Color(0xffffff) : new THREE.Color(0x39d6ff);
              m.color = new THREE.Color().setRGB(BODY[0], BODY[1], BODY[2]);
              m.emissiveIntensity = FEAT;
              m.metalness = 0.1; m.roughness = 0.72;
              m.onBeforeCompile = sh => {
                m.userData.shader = sh;
                sh.uniforms.uOrbEmit = { value: ORB_EMIT };
                sh.uniforms.uOrbPos = { value: ORB.clone() };
                sh.uniforms.uOrbR = { value: ORB_R };
                sh.uniforms.uEyeOpen = { value: 1.0 };
                sh.vertexShader = sh.vertexShader
                  .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
                  .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObjPos = position;');
                sh.fragmentShader = sh.fragmentShader
                  .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;\nuniform float uOrbEmit;\nuniform vec3 uOrbPos;\nuniform float uOrbR;\nuniform float uEyeOpen;')
                  .replace('#include <emissivemap_fragment>',
                    // gate emissive to strong-cyan texels (eyes/cracks), dark body stays dark.
                    // MUST stay inside USE_EMISSIVEMAP so a map-less material can't break the compile.
                    '#ifdef USE_EMISSIVEMAP\n' +
                    '  vec4 _em=texture2D(emissiveMap, vEmissiveMapUv);\n' +
                    '  float _cy=max(_em.g,_em.b);\n' +
                    '  float _gate=smoothstep(0.42,0.62,_cy);\n' +
                    '  totalEmissiveRadiance *= _em.rgb*_gate;\n' +
                    '  float _eye=smoothstep(0.62,0.85,_cy);\n' +          // eyes = hottest cyan -> pinned full, ignores FEAT
                    '  totalEmissiveRadiance=mix(totalEmissiveRadiance, vec3(0.0,1.0,1.0)*2.4, _eye);\n' +
                    '  totalEmissiveRadiance*=mix(1.0, uEyeOpen*uEyeOpen, _eye);\n' +          // eyes shut: the eye texels go dark
                    '#endif\n' +
                    '  float _rim=pow(1.0-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.0,1.0),4.0);\n' +
                    '  totalEmissiveRadiance+=vec3(0.0,0.85,1.0)*_rim*0.45;\n' +
                    // orb: recolour emissive to blue-cyan inside a sphere at the raised hand
                    '  float _od=distance(vObjPos, uOrbPos);\n' +
                    '  float _op=1.0 - smoothstep(uOrbR*0.4, uOrbR, _od);\n' +
                    '  totalEmissiveRadiance=mix(totalEmissiveRadiance, ' + ORB_BLUE + '*uOrbEmit, _op);'
                  );
              };
              m.needsUpdate = true; meshMats.push(m);
            }
          });
          model.rotation.y = ROT;
          root.add(model);
          model.updateWorldMatrix(true, true);

          const box = new THREE.Box3();
          model.traverse(o => {
            if (o.isMesh && o.geometry) {
              if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
              box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
            }
          });
          if (box.isEmpty()) box.set(new THREE.Vector3(-1.24, 0, -1.05), new THREE.Vector3(1.21, 1.70, 1.04));
          const center = box.getCenter(new THREE.Vector3());
          modelSize = box.getSize(new THREE.Vector3());
          model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z)); // feet at y=0
          fitView();

          head = model.getObjectByName(HEAD_BONE);
          if (head) rest.set(head, head.quaternion.clone());

          const chain = PAW_ARM.concat([PAW_WRIST]).map(n => model.getObjectByName(n));
          palm = model.getObjectByName(PAW_PALM);
          if (palm && palm.children.length && chain.every(Boolean)) {
            paw = chain.map(b => ({ obj: b, rest: b.quaternion.clone(), solved: b.quaternion.clone() }));
            wrist = paw[paw.length - 1].obj;
          }

          const wpos = new THREE.Vector3();
          for (const n of WINGS) {
            const b = model.getObjectByName(n);
            if (!b) continue;
            b.getWorldPosition(wpos);
            flapBones[n] = { obj: b, rest: b.quaternion.clone(), side: wpos.x >= 0 ? 1 : -1 };
          }
          // Widen the wingspan. Scale only the ROOT wing bones (whose parent is not
          // itself a wing bone); the child tips ride the same growth once, so a
          // parent+child pair does not compound. flapBone() only writes the
          // quaternion each frame, so this scale stays put.
          for (const n of WINGS) {
            const fb = flapBones[n];
            if (!fb) continue;
            const parentIsWing = fb.obj.parent && WINGS.indexOf(fb.obj.parent.name) >= 0;
            if (!parentIsWing) fb.obj.scale.multiplyScalar(WINGSPAN);
          }

          // real light + white->brand-purple gradient core at the orb hand
          orbLight = new THREE.PointLight(0x6a86ff, ORB_EMIT, 2.6, 2.0);
          orbLight.position.copy(ORB); model.add(orbLight);
          const cv = document.createElement('canvas'); cv.width = cv.height = 128;
          const g = cv.getContext('2d'); const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
          rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.30, 'rgba(224,198,255,0.95)');
          rg.addColorStop(0.60, 'rgba(187,134,252,0.5)'); rg.addColorStop(1, 'rgba(187,134,252,0)');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
          const spTex = new THREE.CanvasTexture(cv); spTex.colorSpace = THREE.SRGBColorSpace;
          orbSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
          orbSprite.position.copy(ORB); orbBase = ORB_R * 2.6; orbSprite.scale.set(orbBase, orbBase, orbBase);
          model.add(orbSprite);

          setTex('albedo.png', true, (m, tx) => { m.map = tx; m.emissiveMap = tx; });
          setTex('normal.png', false, (m, tx) => { m.normalMap = tx; });
          setTex('mr.png', false, (m, tx) => { m.roughnessMap = tx; m.metalnessMap = tx; m.metalness = 1.0; m.roughness = 1.0; });

          dressed = true;
          if (posterRef.current && !motionReduced()) posterRef.current.style.display = 'none';
        } catch (e) { /* leave the poster up if the model can't be dressed */ }
      }, undefined, () => { /* GLB failed to load: poster stays */ });

      // interaction: cursor tracking + click flap + head-raise; shake() driven from the parent
      let px = 0, py = 0, tx = 0, ty = 0, clickAt = -999, shakeAt = -999;
      let coverOn = 0, coverK = 0, lastT = 0;
      const clock = new THREE.Clock();
      api.current.shake = () => { shakeAt = clock.getElapsedTime(); };
      api.current.cover = on => { coverOn = on ? 1 : 0; };
      let activeAt = -999;                       // last pointer move / resize
      const onMove = e => {
        px = (e.clientX / innerWidth) * 2 - 1; py = (e.clientY / innerHeight) * 2 - 1;
        activeAt = clock.getElapsedTime();
      };
      const onDown = () => { clickAt = clock.getElapsedTime(); };
      addEventListener('pointermove', onMove);
      host.addEventListener('pointerdown', onDown);

      const _pw = new THREE.Quaternion(), _rw = new THREE.Quaternion(), _dw = new THREE.Quaternion(),
        _tw = new THREE.Quaternion(), _e = new THREE.Euler(), _q = new THREE.Quaternion(),
        _pf = new THREE.Quaternion(), _df = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1);
      function aimHead(yaw, pitch) {
        if (!head || !head.parent) return;
        head.parent.getWorldQuaternion(_pw);
        _rw.copy(_pw).multiply(rest.get(head));
        _e.set(pitch, yaw, 0, 'YXZ'); _dw.setFromEuler(_e);
        _tw.copy(_dw).multiply(_rw);
        _q.copy(_pw).invert().multiply(_tw);
        head.quaternion.slerp(_q, 0.18);
      }
      function flapBone(fb, angle) {          // rotate about world-Z, expressed in the bone's parent frame
        fb.obj.parent.getWorldQuaternion(_pf);
        _df.setFromAxisAngle(_Z, angle);
        _q.copy(_pf).invert().multiply(_df).multiply(_pf).multiply(fb.rest);
        fb.obj.quaternion.copy(_q);
      }

      // Cover pose, solved from the rest pose every frame and blended in by k, so the paw
      // eases between rest and cover and never drifts.
      const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v1 = new THREE.Vector3(),
        _v2 = new THREE.Vector3(), _bq = new THREE.Quaternion(), _sw = new THREE.Quaternion(),
        _eye = new THREE.Vector3(), _cam = new THREE.Vector3(), _tgt = new THREE.Vector3(),
        _side = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
      // rotate bone b (in world space) so the direction from..to turns toward dir
      function swing(b, from, to, dir) {
        _v1.copy(to).sub(from).normalize();
        _sw.setFromUnitVectors(_v1, dir);
        b.getWorldQuaternion(_bq);
        b.parent.getWorldQuaternion(_pw);
        b.quaternion.copy(_pw.invert().multiply(_sw).multiply(_bq));
        b.updateWorldMatrix(false, true);
      }
      function fingerCentroid(out) {
        out.set(0, 0, 0);
        for (const f of palm.children) out.add(f.getWorldPosition(_b));
        return out.multiplyScalar(1 / palm.children.length);
      }
      function coverPaw(k) {
        if (!paw) return;
        for (const b of paw) b.obj.quaternion.copy(b.rest);
        if (k <= 0.001) return;
        // On the camera ray through the eyes, so the paw covers them from the viewer's
        // side at any head tilt.
        head.updateWorldMatrix(true, false);
        head.localToWorld(_eye.set(EYE[0], EYE[1], EYE[2]));
        _cam.copy(camera.position).sub(_eye).normalize();
        _side.crossVectors(_UP, _cam).normalize();       // screen right = the paw's side
        _eye.addScaledVector(_cam, PAW_FWD);
        _tgt.copy(_eye).addScaledVector(_side, WRIST_SIDE);
        paw[0].obj.updateWorldMatrix(true, true);
        // CCD on the arm: bring the wrist beside the eyes
        for (let it = 0; it < 8; it++) {
          for (let i = PAW_ARM.length - 1; i >= 0; i--) {
            const b = paw[i].obj;
            wrist.getWorldPosition(_a);
            b.getWorldPosition(_v2);
            swing(b, _v2, _a, _b.copy(_tgt).sub(_v2).normalize());
          }
        }
        // wrist: lay the fingers across the eyes, toward the far side, tipped down a touch
        wrist.getWorldPosition(_a);
        fingerCentroid(_tgt);
        swing(wrist, _a, _tgt, _v2.copy(_side).negate().addScaledVector(_UP, -FINGER_DROP).normalize());
        for (const b of paw) {
          b.solved.copy(b.obj.quaternion);
          b.obj.quaternion.copy(b.rest).slerp(b.solved, k);
        }
      }

      function animate(t) {
        tx += (px - tx) * 0.06; ty += (py - ty) * 0.06;
        const dt = Math.min(t - lastT, 0.1); lastT = t;   // time-based, so slow GPUs ease at the same pace
        coverK += (coverOn - coverK) * (1 - Math.exp(-dt / COVER_TAU));
        const ease = coverK * coverK * (3 - 2 * coverK);   // smoothstep for the pose blend
        const ct = t - clickAt, st = t - shakeAt;
        const wp = (ct >= 0 && ct < 0.45) ? Math.sin(ct / 0.45 * Math.PI) * 0.85 : 0;   // one fast wing flap (eased)
        const hr = (ct >= 0 && ct < 0.5) ? Math.sin(ct / 0.5 * Math.PI) * 0.32 : 0;      // head-raise with the flap
        const sh = (st >= 0 && st < 0.8) ? Math.sin(st * 18.0) * 0.6 * (1 - st / 0.8) : 0; // "no" head-shake
        root.rotation.y = -tx * 0.10 * (1 - ease);
        // covered: stop following the cursor and dip the head into the paw
        const follow = 1 - ease;
        aimHead(tx * 0.5 * follow + sh, ty * 0.30 * follow + Math.sin(t * 1.3) * 0.05 - hr + COVER_DIP * ease);
        coverPaw(ease);
        const wingAng = FLAP * Math.sin(t * 2.2) + wp;
        for (const n in flapBones) {
          const fb = flapBones[n];
          if (WINGS.indexOf(n) >= 0) flapBone(fb, wingAng * fb.side);
        }
        // orb glow pulses on the same 2.6s cadence as a focused login input
        // (its FocusOrbit), so the crest and the form breathe together
        const orbPulse = 0.5 + 0.5 * Math.sin(t * (Math.PI * 2 / ORB_PULSE_S)); // 0..1
        const orbEmit = ORB_EMIT * (0.75 + 0.5 * orbPulse);                     // ~0.75..1.25 x
        const breathe = FEAT * (1 + Math.sin(t * 1.4) * 0.12);
        for (const m of meshMats) {
          m.emissiveIntensity = breathe;
          if (m.userData.shader) {
            m.userData.shader.uniforms.uOrbEmit.value = orbEmit;
            m.userData.shader.uniforms.uEyeOpen.value = 1 - ease;
          }
        }
        if (orbLight) orbLight.intensity = orbEmit;
        if (orbSprite) { const s = orbBase * (0.9 + 0.2 * orbPulse); orbSprite.scale.set(s, s, s); }
      }
      // Full rate only while something is in motion (cursor easing, a flap, a shake,
      // the paw covering/uncovering); at rest the idle breathing runs at IDLE_FPS.
      // The per-frame easing in animate() is tuned for full rate, so it only ever
      // runs at full rate while it matters.
      let lastDraw = -1;
      function busy(t) {
        return t - activeAt < ACTIVE_S || t - clickAt < 0.5 || t - shakeAt < 0.8 ||
          Math.abs(coverOn - coverK) > 0.002;
      }
      function tick() {
        // Reduce motion turned on while the scene runs: motion.css hides it, so
        // stop drawing. onMotionChange below starts it again when it goes off.
        if (motionReduced()) { raf = 0; return; }
        raf = requestAnimationFrame(tick);
        const t = clock.getElapsedTime();
        if (!busy(t) && t - lastDraw < 1 / IDLE_FPS - 0.004) return;
        lastDraw = t;
        try { animate(t); } catch (e) { /* a bad frame must not blank the login */ }
        renderer.render(scene, camera);
      }
      tick();

      // The poster stands in for the hidden scene while motion is reduced.
      const offMotion = onMotionChange(() => {
        if (disposed) return;
        const reduced = motionReduced();
        if (posterRef.current && dressed) posterRef.current.style.display = reduced ? '' : 'none';
        if (!reduced && !raf) tick();
      });

      const onResize = () => {
        W = host.clientWidth; H = host.clientHeight; renderer.setSize(W, H); fitView();
        activeAt = clock.getElapsedTime();
      };
      addEventListener('resize', onResize);

      return () => {
        disposed = true;
        offMotion();
        cancelAnimationFrame(raf);
        removeEventListener('pointermove', onMove);
        removeEventListener('resize', onResize);
        host.removeEventListener('pointerdown', onDown);
        // renderer.dispose() leaves the scene's GPU buffers behind: free them,
        // then drop the WebGL context itself.
        try {
          scene.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            const mats = o.material ? [].concat(o.material) : [];
            for (const m of mats) {
              for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose();
              m.dispose();
            }
          });
        } catch (e) { /* ignore */ }
        try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) { /* ignore */ }
        if (renderer && renderer.domElement && renderer.domElement.parentNode)
          renderer.domElement.parentNode.removeChild(renderer.domElement);
        if (posterRef.current) posterRef.current.style.display = '';
      };
    } catch (e) {
      // WebGL unavailable / init failed: the poster carries the login
      if (renderer) { try { renderer.dispose(); } catch (_) { /* ignore */ } }
      return () => { disposed = true; if (raf) cancelAnimationFrame(raf); };
    }
  }, [live]);

  return (
    <div className="login-dragon" aria-hidden="true">
      <img ref={posterRef} className="ld-poster" src={DIR + 'poster.webp'} alt="" />
      <div className="ld-scene" ref={hostRef} />
      <div className="ld-glow" />
    </div>
  );
});

export default LoginDragon;
