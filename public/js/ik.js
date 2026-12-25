import * as THREE from 'three';
export const v = (x, y, z) => new THREE.Vector3(x, y, z);
// rotate a bone so that its child lies along a world direction
export function point(bone, child, direction) {
  const current = child.getWorldPosition(v()).sub(bone.getWorldPosition(v())).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(current, direction.clone().normalize());
  const world_turn = turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world_turn));
  bone.updateMatrixWorld(true);
}
// two bone reach: hand or foot goes to target, elbow or knee bends towards pole
export function reach(upper, lower, end, target, pole) {
  const root = upper.getWorldPosition(v()), middle = lower.getWorldPosition(v());
  const a = middle.distanceTo(root), b = end.getWorldPosition(v()).distanceTo(middle);
  const line = target.clone().sub(root), d = Math.min(line.length(), a + b - 0.001);
  line.normalize();
  const along = (a * a + d * d - b * b) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along));
  const bend = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
  point(upper, lower, line.clone().multiplyScalar(along).addScaledVector(bend, out));
  point(lower, end, target.clone().sub(lower.getWorldPosition(v())));
}
