import Phaser from 'phaser';

export type InputState = {
  axis: Phaser.Math.Vector2;
  shootPressed: boolean;
  dashPressed: boolean;
};

export class MobileInput {
  readonly state: InputState = {
    axis: new Phaser.Math.Vector2(0, 0),
    shootPressed: false,
    dashPressed: false
  };

  private readonly keys: Record<string, Phaser.Input.Keyboard.Key>;
  private readonly stickZone = document.querySelector<HTMLDivElement>('#stick-zone')!;
  private readonly stick = document.querySelector<HTMLDivElement>('#stick')!;
  private readonly shootButton = document.querySelector<HTMLButtonElement>('#shoot-button')!;
  private readonly dashButton = document.querySelector<HTMLButtonElement>('#dash-button')!;
  private activeStickId: number | null = null;

  constructor(scene: Phaser.Scene) {
    this.keys = scene.input.keyboard!.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT') as Record<string, Phaser.Input.Keyboard.Key>;
    this.bindStick();
    this.bindButtons();
  }

  update(): void {
    const keyboardAxis = new Phaser.Math.Vector2(
      Number(this.keys.D.isDown || this.keys.RIGHT.isDown) - Number(this.keys.A.isDown || this.keys.LEFT.isDown),
      Number(this.keys.S.isDown || this.keys.DOWN.isDown) - Number(this.keys.W.isDown || this.keys.UP.isDown)
    );

    if (keyboardAxis.lengthSq() > 0) {
      this.state.axis.copy(keyboardAxis.normalize());
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) {
      this.state.shootPressed = true;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.SHIFT)) {
      this.state.dashPressed = true;
    }
  }

  consumeShoot(): boolean {
    const pressed = this.state.shootPressed;
    this.state.shootPressed = false;
    return pressed;
  }

  consumeDash(): boolean {
    const pressed = this.state.dashPressed;
    this.state.dashPressed = false;
    return pressed;
  }

  private bindStick(): void {
    this.stickZone.addEventListener('pointerdown', (event) => {
      this.activeStickId = event.pointerId;
      this.stickZone.setPointerCapture(event.pointerId);
      this.updateStick(event);
    });

    this.stickZone.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.activeStickId) {
        this.updateStick(event);
      }
    });

    const release = (event: PointerEvent) => {
      if (event.pointerId !== this.activeStickId) return;
      this.activeStickId = null;
      this.state.axis.set(0, 0);
      this.stick.style.transform = 'translate(0px, 0px)';
    };

    this.stickZone.addEventListener('pointerup', release);
    this.stickZone.addEventListener('pointercancel', release);
  }

  private updateStick(event: PointerEvent): void {
    const rect = this.stickZone.getBoundingClientRect();
    const center = new Phaser.Math.Vector2(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const pointer = new Phaser.Math.Vector2(event.clientX, event.clientY);
    const delta = pointer.subtract(center);
    const max = rect.width * 0.34;
    const length = Math.min(max, delta.length());
    const direction = delta.lengthSq() > 0 ? delta.normalize() : delta;
    this.state.axis.copy(direction.clone().scale(length / max));
    this.stick.style.transform = `translate(${direction.x * length}px, ${direction.y * length}px)`;
  }

  private bindButtons(): void {
    const press = (button: HTMLButtonElement, action: () => void) => {
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        action();
      });
    };

    press(this.shootButton, () => {
      this.state.shootPressed = true;
    });
    press(this.dashButton, () => {
      this.state.dashPressed = true;
    });
  }
}
