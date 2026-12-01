import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Player } from './player.js';

// ==========================================
// 1. 基礎 Three.js 場景設置
// ==========================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 50, 200);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// 光照
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(20, 40, 20);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 100;
dirLight.shadow.camera.left = -50;
dirLight.shadow.camera.right = 50;
dirLight.shadow.camera.top = 50;
dirLight.shadow.camera.bottom = -50;
scene.add(dirLight);

// ==========================================
// 2. Cannon-es 物理世界設置
// ==========================================
const world = new CANNON.World();
world.gravity.set(0, -9.82, 0); // 重力
world.broadphase = new CANNON.NaiveBroadphase();
world.solver.iterations = 10;

// 地面 (物理)
const groundBody = new CANNON.Body({
    mass: 0, // 0 表示靜態物體
    shape: new CANNON.Plane(),
    material: new CANNON.Material('ground')
});
groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2); // 旋轉使其水平
world.addBody(groundBody);

// 地面 (視覺)
const groundGeo = new THREE.PlaneGeometry(400, 400);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x445544 }); // 暗綠色
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// 加入一些障碍物 (箱子) 來測試碰撞！
const boxGeo = new THREE.BoxGeometry(3, 3, 3);
const boxMat = new THREE.MeshStandardMaterial({ color: 0x884422 });
for (let i = 0; i < 10; i++) {
    // 視覺
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    boxMesh.position.set(Math.random() * 40 - 20, 1.5, Math.random() * -40 - 10);
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    scene.add(boxMesh);

    // 物理
    const boxBody = new CANNON.Body({
        mass: 50, // 有重量，可以被撞飛
        shape: new CANNON.Box(new CANNON.Vec3(1.5, 1.5, 1.5))
    });
    boxBody.position.copy(boxMesh.position);
    world.addBody(boxBody);
    
    // 將視覺和物理綁定，方便更新
    boxMesh.userData.body = boxBody;
}

// ==========================================
// 3. 初始化玩家與輸入系統
// ==========================================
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

// 手機搖桿
const joystickZone = document.createElement('div');
joystickZone.style.cssText = 'position: absolute; bottom: 0; left: 0; width: 50%; height: 60%; z-index: 10;';
document.body.appendChild(joystickZone);
const joystick = nipplejs.create({ zone: joystickZone, color: 'white', size: 120, dynamicPage: true, fadeTime: 0 });
joystick.on('move', (evt, data) => { input.x = data.vector.x; input.y = data.vector.y; });
joystick.on('end', () => { input.x = 0; input.y = 0; });

// 手機 N2O
const boostBtn = document.getElementById('boost-btn');
boostBtn.addEventListener('touchstart', (e) => { e.preventDefault(); input.boost = true; });
boostBtn.addEventListener('touchend', (e) => { e.preventDefault(); input.boost = false; });
boostBtn.addEventListener('mousedown', () => input.boost = true);
boostBtn.addEventListener('mouseup', () => input.boost = false);

// ==========================================
// 4. 相機跟隨與主迴圈
// ==========================================
const cameraOffset = new THREE.Vector3(0, 8, -15);
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const deltaTime = clock.getDelta();

    // 1. 更新物理世界 (固定步長 1/60 秒)
    world.step(1 / 60, deltaTime, 3);

    // 2. 更新玩家 (輸入 -> 物理 -> 視覺同步)
    player.update(input, deltaTime);

    // 3. 更新障礙物 (讓被撞击的箱子物理與視覺同步)
    scene.children.forEach(child => {
        if (child.userData.body) {
            child.position.copy(child.userData.body.position);
            child.quaternion.copy(child.userData.body.quaternion);
        }
    });

    // 4. 相機平滑跟隨
    const relativeOffset = cameraOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), player.mesh.rotation.y);
    const targetCameraPos = player.mesh.position.clone().add(relativeOffset);
    camera.position.lerp(targetCameraPos, 0.1);
    
    // 相機看著車頭前方一點點，而不是正中心，這樣更有速度感
    const lookAtTarget = player.mesh.position.clone().add(new THREE.Vector3(0, 1, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), player.mesh.rotation.y));
    camera.lookAt(lookAtTarget);

    // 5. 渲染
    renderer.render(scene, camera);
}

// 視窗縮放處理
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// 啟動！
animate();
