import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Player } from './player.js';

// 1. Three.js 場景
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 50, 200);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// 光照 (降低陰影解析度以提升效能)
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(20, 40, 20);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 1024; // 從 2048 降到 1024
dirLight.shadow.mapSize.height = 1024;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 100;
dirLight.shadow.camera.left = -50;
dirLight.shadow.camera.right = 50;
dirLight.shadow.camera.top = 50;
dirLight.shadow.camera.bottom = -50;
scene.add(dirLight);

// 2. Cannon-es 物理世界
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0);
world.broadphase = new CANNON.NaiveBroadphase();

// 地面
const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
world.addBody(groundBody);

const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x445544 })
);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// 3. 生成障碍物 (箱子)
// 【修正】：將箱子生成在 Z 軸正方向 (玩家車頭朝向)，這樣一出生就能看到！
const dynamicObjects = []; // 專門追蹤需要物理更新的物件
const boxGeo = new THREE.BoxGeometry(3, 3, 3);
const boxMat = new THREE.MeshStandardMaterial({ color: 0x884422 });

for (let i = 0; i < 15; i++) {
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    // 生成在 X: -20~20, Z: 10~50 (玩家正前方)
    boxMesh.position.set(Math.random() * 40 - 20, 1.5, Math.random() * 40 + 10); 
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    scene.add(boxMesh);

    const boxBody = new CANNON.Body({
        mass: 50,
        shape: new CANNON.Box(new CANNON.Vec3(1.5, 1.5, 1.5))
    });
    boxBody.position.copy(boxMesh.position);
    world.addBody(boxBody);
    
    // 存入陣列，避免每幀遍歷整個 scene
    dynamicObjects.push({ mesh: boxMesh, body: boxBody });
}

// 4. 玩家與輸入系統
const player = new Player(scene, world);
const input = { x: 0, y: 0, boost: false };

// PC 鍵盤
window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyW') input.y = 1;
    if (e.code === 'KeyS') input.y = -1;
    if (e.code === 'KeyA') input.x = -1;
    if (e.code === 'KeyD') input.x = 1;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.boost = true;
});
window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.code === 'KeyS') input.y = 0;
    if (e.code === 'KeyA' || e.code === 'KeyD') input.x = 0;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.boost = false;
});

// 【修正】：手機搖桿改為「固定位置 (static)」，不再滿螢幕亂跑
const joystickZone = document.createElement('div');
joystickZone.style.cssText = 'position: absolute; bottom: 20px; left: 20px; width: 150px; height: 150px; z-index: 10;';
document.body.appendChild(joystickZone);

const joystick = nipplejs.create({
    zone: joystickZone,
    mode: 'static',       // 固定模式
    position: { left: '50%', top: '50%' },
    color: 'white',
    size: 120,
    restOpacity: 0.5,     // 待機時半透明，按下去變實心
    fadeTime: 0
});

joystick.on('move', (evt, data) => { 
    input.x = data.vector.x; 
    input.y = data.vector.y; 
});
joystick.on('end', () => { 
    input.x = 0; 
    input.y = 0; 
});

// 【修正】：加速鍵增加 touchcancel 處理，防止手指滑出按鈕導致加速卡住
const boostBtn = document.getElementById('boost-btn');
const setBoost = (state) => { 
    input.boost = state; 
    boostBtn.classList.toggle('active', state); 
};

boostBtn.addEventListener('touchstart', (e) => { e.preventDefault(); setBoost(true); });
boostBtn.addEventListener('touchend', (e) => { e.preventDefault(); setBoost(false); });
boostBtn.addEventListener('touchcancel', (e) => { e.preventDefault(); setBoost(false); }); // 關鍵修正
boostBtn.addEventListener('mousedown', () => setBoost(true));
boostBtn.addEventListener('mouseup', () => setBoost(false));
boostBtn.addEventListener('mouseleave', () => setBoost(false));

// 5. 主迴圈
const cameraOffset = new THREE.Vector3(0, 8, -15);

function animate() {
    requestAnimationFrame(animate);

    // 物理步長固定為 1/60，不傳入 deltaTime 避免計算量暴增
    world.step(1 / 60); 

    player.update(input);

    // 【效能優化】：只更新動態物件陣列，不遍歷整個 scene
    for (let i = 0; i < dynamicObjects.length; i++) {
        const obj = dynamicObjects[i];
        obj.mesh.position.copy(obj.body.position);
        obj.mesh.quaternion.copy(obj.body.quaternion);
    }

    // 相機跟隨
    const relativeOffset = cameraOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), player.mesh.rotation.y);
    const targetCameraPos = player.mesh.position.clone().add(relativeOffset);
    camera.position.lerp(targetCameraPos, 0.1);
    
    const lookAtTarget = player.mesh.position.clone().add(new THREE.Vector3(0, 1, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.mesh.rotation.y));
    camera.lookAt(lookAtTarget);

    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
