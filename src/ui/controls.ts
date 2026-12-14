import type { InputState, SkillSlot } from '../game/types';

export class InputController {
  private keys = new Set<string>();
  private pendingSkill: SkillSlot | null = null;

  // Virtual joystick state (touch/pointer)
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyDx = 0;
  private joyDy = 0;
  private readonly joyMaxRadius = 52;

  private joyZoneEl: HTMLElement | null = null;
  private joyBaseEl: HTMLElement | null = null;
  private joyKnobEl: HTMLElement | null = null;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: (e: TouchEvent) => void;

  constructor() {
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundTouchStart = this.onTouchStart.bind(this);
    this.boundTouchMove = this.onTouchMove.bind(this);
    this.boundTouchEnd = this.onTouchEnd.bind(this);
  }

  public attach(joyZoneEl: HTMLElement, joyBaseEl: HTMLElement, joyKnobEl: HTMLElement): void {
    this.detach();
    this.joyZoneEl = joyZoneEl;
    this.joyBaseEl = joyBaseEl;
    this.joyKnobEl = joyKnobEl;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    joyZoneEl.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    joyZoneEl.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    joyZoneEl.addEventListener('touchend', this.boundTouchEnd, { passive: false });
    joyZoneEl.addEventListener('touchcancel', this.boundTouchEnd, { passive: false });
  }

  public detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    if (this.joyZoneEl) {
      this.joyZoneEl.removeEventListener('touchstart', this.boundTouchStart);
      this.joyZoneEl.removeEventListener('touchmove', this.boundTouchMove);
      this.joyZoneEl.removeEventListener('touchend', this.boundTouchEnd);
      this.joyZoneEl.removeEventListener('touchcancel', this.boundTouchEnd);
    }
    this.keys.clear();
    this.resetJoystick();
  }

  public triggerSkill(slot: SkillSlot): void {
    this.pendingSkill = slot;
  }

  public poll(): InputState {
    let dx = this.joyDx;
    let dy = this.joyDy;

    // Keyboard overrides / combines
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      dx = kx / len;
      dy = ky / len;
    }

    const skillPressed = this.pendingSkill;
    this.pendingSkill = null;

    return { dx, dy, skillPressed };
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.keys.add(e.code);
    if (e.code === 'Digit1' || e.code === 'KeyJ' || e.code === 'Space') {
      this.pendingSkill = 0;
    } else if (e.code === 'Digit2' || e.code === 'KeyK') {
      this.pendingSkill = 1;
    } else if (e.code === 'Digit3' || e.code === 'KeyL') {
      this.pendingSkill = 2;
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onTouchStart(e: TouchEvent): void {
    e.preventDefault();
    if (this.joyTouchId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch || !this.joyZoneEl || !this.joyBaseEl || !this.joyKnobEl) return;

    this.joyTouchId = touch.identifier;
    const rect = this.joyZoneEl.getBoundingClientRect();
    this.joyOriginX = touch.clientX;
    this.joyOriginY = touch.clientY;

    this.joyBaseEl.style.left = `${touch.clientX - rect.left}px`;
    this.joyBaseEl.style.top = `${touch.clientY - rect.top}px`;
    this.joyBaseEl.classList.add('active');
    this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
    this.joyDx = 0;
    this.joyDy = 0;
  }

  private onTouchMove(e: TouchEvent): void {
    e.preventDefault();
    if (this.joyTouchId === null || !this.joyKnobEl) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joyTouchId) {
        const rawDx = t.clientX - this.joyOriginX;
        const rawDy = t.clientY - this.joyOriginY;
        const dist = Math.hypot(rawDx, rawDy);
        const clamped = Math.min(dist, this.joyMaxRadius);
        const angle = Math.atan2(rawDy, rawDx);

        const knobX = Math.cos(angle) * clamped;
        const knobY = Math.sin(angle) * clamped;
        this.joyKnobEl.style.transform = `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;

        if (dist > 6) {
          this.joyDx = knobX / this.joyMaxRadius;
          this.joyDy = knobY / this.joyMaxRadius;
        } else {
          this.joyDx = 0;
          this.joyDy = 0;
        }
        break;
      }
    }
  }

  private onTouchEnd(e: TouchEvent): void {
    e.preventDefault();
    if (this.joyTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.joyTouchId) {
        this.resetJoystick();
        break;
      }
    }
  }

  private resetJoystick(): void {
    this.joyTouchId = null;
    this.joyDx = 0;
    this.joyDy = 0;
    if (this.joyBaseEl) {
      this.joyBaseEl.classList.remove('active');
    }
    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = 'translate(-50%, -50%)';
    }
  }
}
