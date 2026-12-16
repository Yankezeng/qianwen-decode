// A damped spring, stepped in small increments for consistent 30/60/120 Hz input.
function clamp(x, low, high) { return Math.max(low, Math.min(high, x)); }
class ClothMotion {
  constructor(pitch, yaw) { this.reset(pitch, yaw); }
  reset(pitch, yaw) { this.x = this.y = this.vx = this.vy = this.phase = 0; this.pitch = pitch; this.yaw = yaw; }
  impulse(dx, dy) { this.vx = clamp(this.vx + dx * 0.045, -3.2, 3.2); this.vy = clamp(this.vy + dy * 0.040, -2.8, 2.8); }
  step(elapsed, targetPitch, targetYaw) {
    const duration = clamp(elapsed, 0, 0.05), count = Math.max(1, Math.ceil(duration / (1 / 120))), dt = duration / count;
    for (let i = 0; i < count; i++) {
      this.vx += (-52 * this.x - 7.5 * this.vx) * dt;
      this.vy += (-60 * this.y - 8 * this.vy) * dt;
      this.x = clamp(this.x + this.vx * dt, -0.50, 0.50);
      this.y = clamp(this.y + this.vy * dt, -0.45, 0.45);
    }
    this.phase += duration * 4;
    const blend = 1 - Math.exp(-18 * duration);
    const deltaYaw = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
    this.yaw += deltaYaw * blend;
    this.pitch += (targetPitch - this.pitch) * blend;
    const active = Math.max(Math.abs(this.x), Math.abs(this.y), Math.abs(this.vx), Math.abs(this.vy), Math.abs(deltaYaw), Math.abs(targetPitch - this.pitch)) > 0.0008;
    if (!active) { this.reset(targetPitch, targetYaw); }
    return active;
  }
}
// Silk has a very small continuous breeze while visible. Keep its phase
// continuous when the drag spring settles, so the fabric never snaps to rest.
class ScarfMotion extends ClothMotion {
  step(elapsed, targetPitch, targetYaw) {
    const phase = this.phase;
    super.step(elapsed, targetPitch, targetYaw);
    this.phase = (phase + clamp(elapsed, 0, 0.05) * 1.15) % (Math.PI * 200);
    return true;
  }
}
module.exports = { ClothMotion: ClothMotion, ScarfMotion: ScarfMotion };
