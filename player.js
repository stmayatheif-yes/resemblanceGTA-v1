import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        
        // 預先創建向量，避免每幀 new 新物件導致 GC (記憶體回收) 卡頓
        this._forwardVec = new CANNON.Vec3(0, 0, 1);
        this._forceVec = new CANNON.Vec3();
        
        this._createVisualModel();
        this._createPhysicsBody();
        
        this.world.addBody(this.body);
    }

    _createVisualModel() {
        this.mesh = new THREE.Group();

        const bodyGeo = new THREE.BoxGeometry(2, 0.8, 4.5);
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff2222, metalness: 0.6, roughness: 0.4 });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.6;
        bodyMesh.castShadow = true;
        this.mesh.add(bodyMesh);

        const roofGeo = new THREE.BoxGeometry(1.6, 0.7, 2.2);
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.2 });
        const roofMesh = new THREE.Mesh(roofGeo, roofMat);
        roofMesh.position.y = 1.15;
        roofMesh.position.z = -0.3;
        roofMesh.castShadow = true;
        this.mesh.add(roofMesh);

        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 16);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
        const wheelPositions = [[-1.1, 0.4, 1.3], [1.1, 0.4, 1.3], [-1.1, 0.4, -1.3], [1.1, 0.4, -1.3]];
        
        wheelPositions.forEach(pos => {
            const wheel = new THREE.Mesh(wheelGeo, wheelMat);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(...pos);
            wheel.castShadow = true;
            this.mesh.add(wheel);
        });

        this.scene.add(this.mesh);
    }

    _createPhysicsBody() {
        const shape = new CANNON.Box(new CANNON.Vec3(1, 0.6, 2.25));
        this.body = new CANNON.Body({
            mass: 150,
            shape: shape,
            position: new CANNON.Vec3(0, 2, 0),
            linearDamping: 0.3 // 增加空氣阻力，讓車更容易停下
        });
        
        this.body.angularFactor.set(0, 1, 0); // 鎖定翻滾
    }

    update(input) {
        const maxSpeed = input.boost ? 45 : 25;
        const acceleration = input.boost ? 40 : 20;
        const turnSpeed = 2.5;

        // 獲取當前前方向量 (重用物件)
        this.body.vectorToWorldFrame(this._forwardVec, this._forwardVec);
        const currentSpeed = this.body.velocity.dot(this._forwardVec);

        // 1. 油門與煞車
        if (input.y !== 0) {
            if ((input.y > 0 && currentSpeed < maxSpeed) || (input.y < 0 && currentSpeed > -maxSpeed / 2)) {
                const forceMag = acceleration * input.y * this.body.mass;
                this._forceVec.copy(this._forwardVec).scale(forceMag);
                this.body.applyForce(this._forceVec);
            }
        }

        // 2. 轉向
        const speedFactor = Math.min(Math.abs(currentSpeed) / 10, 1);
        if (Math.abs(currentSpeed) > 0.5) {
            const turnDirection = currentSpeed > 0 ? 1 : -1;
            this.body.angularVelocity.y = -input.x * turnSpeed * speedFactor * turnDirection;
        } else {
            this.body.angularVelocity.y *= 0.9;
        }

        // 3. 同步視覺與物理
        this.mesh.position.copy(this.body.position);
        this.mesh.quaternion.copy(this.body.quaternion);
        
        if (this.body.position.y < -10) {
            this.body.position.set(0, 5, 0);
            this.body.velocity.set(0, 0, 0);
            this.body.angularVelocity.set(0, 0, 0);
        }
    }
}
