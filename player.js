import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        
        this._createVisualModel();
        this._createPhysicsBody();
        
        // 將物理剛體加入物理世界
        this.world.addBody(this.body);
    }

    // 1. 建立視覺模型 (Low-Poly 跑車)
    _createVisualModel() {
        this.mesh = new THREE.Group();

        // 車身 (主體)
        const bodyGeo = new THREE.BoxGeometry(2, 0.8, 4.5);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff2222, metalness: 0.6, roughness: 0.4 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.6;
        bodyMesh.castShadow = true;
        this.mesh.add(bodyMesh);

        // 車頂 (駕駛艙)
        const roofGeo = new THREE.BoxGeometry(1.6, 0.7, 2.2);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.2 }); // 黑色玻璃感
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.y = 1.15;
        roofMesh.position.z = -0.3;
        roofMesh.castShadow = true;
        this.mesh.add(roofMesh);

        // 輪子 (裝飾用，4個圓柱體)
        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
        const wheelPositions = [
            [-1.1, 0.4, 1.3], [1.1, 0.4, 1.3],   // 前輪
            [-1.1, 0.4, -1.3], [1.1, 0.4, -1.3]  // 後輪
        ];
        
        wheelPositions.forEach(pos => {
            const wheel = new THREE.Mesh(wheelGeo, wheelMat);
            wheel.rotation.z = Math.PI / 2; // 橫放
            wheel.position.set(...pos);
            wheel.castShadow = true;
            this.mesh.add(wheel);
        });

        // 車燈 (簡單用發光材質)
        const lightGeo = new THREE.BoxGeometry(0.4, 0.2, 0.1);
        const headlightMat = new THREE.MeshStandardMaterial({ color: 0xffffaa, emissive: 0xffffaa, emissiveIntensity: 1 });
        const taillightMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 1 });
        
        const hl1 = new THREE.Mesh(lightGeo, headlightMat); hl1.position.set(-0.6, 0.6, 2.25); this.mesh.add(hl1);
        const hl2 = new THREE.Mesh(lightGeo, headlightMat); hl2.position.set(0.6, 0.6, 2.25); this.mesh.add(hl2);
        const tl1 = new THREE.Mesh(lightGeo, taillightMat); tl1.position.set(-0.6, 0.6, -2.25); this.mesh.add(tl1);
        const tl2 = new THREE.Mesh(lightGeo, taillightMat); tl2.position.set(0.6, 0.6, -2.25); this.mesh.add(tl2);

        this.scene.add(this.mesh);
    }

    // 2. 建立物理剛體 (碰撞體)
    _createPhysicsBody() {
        const shape = new CANNON.Box(new CANNON.Vec3(1, 0.6, 2.25)); // 半徑
        this.body = new CANNON.Body({
            mass: 150, // 重量 (kg)
            shape: shape,
            position: new CANNON.Vec3(0, 2, 0) // 初始位置 (從天上掉下來)
        });
        
        // 關鍵：鎖定 X 和 Z 軸的旋轉，防止車輛撞擊時翻車 (GTA 街機手感必備)
        this.body.angularFactor.set(0, 1, 0);
        
        // 增加物理材質的摩擦力
        this.body.material = new CANNON.Material('car');
    }

    // 3. 更新邏輯 (每幀呼叫)
    update(input, deltaTime) {
        const maxSpeed = input.boost ? 40 : 20;
        const acceleration = input.boost ? 30 : 15;
        const turnSpeed = 2.5;

        // --- 物理驅動邏輯 ---
        // 獲取車輛當前的前方向量
        const forward = new CANNON.Vec3(0, 0, 1);
        this.body.vectorToWorldFrame(forward, forward);

        // 計算當前速度在前方向量上的投影
        const currentSpeed = this.body.velocity.dot(forward);

        // 1. 油門與煞車
        if (input.y !== 0) {
            // 如果還沒達到最大速度，則施加力
            if ((input.y > 0 && currentSpeed < maxSpeed) || (input.y < 0 && currentSpeed > -maxSpeed / 2)) {
                const forceMag = acceleration * input.y;
                this.body.applyForce(forward.scale(forceMag * this.body.mass));
            }
        } else {
            // 沒有油門時，施加空氣阻力/摩擦力讓車停下
            const dragForce = currentSpeed * -2.0;
            this.body.applyForce(forward.scale(dragForce * this.body.mass));
        }

        // 2. 轉向 (只有在移動時轉向才有效)
        const speedFactor = Math.min(Math.abs(currentSpeed) / 10, 1);
        if (Math.abs(currentSpeed) > 0.5) {
            // 根據速度方向決定轉向靈敏度
            const turnDirection = currentSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y *= 0.9; // 停止時減小角速度
        }

        // --- 同步視覺與物理 ---
        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);
        
        // 防止車子掉出地圖 (如果 Y 小於 -10，重置位置)
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
