import Phaser from 'phaser';
import './styles.css';
import { MobileInput } from './input';

const WORLD = { width: 1280, height: 720 };

type EnemyKind = 'chaser' | 'shooter' | 'brute';

type Enemy = {
  sprite: Phaser.Physics.Arcade.Sprite;
  hp: number;
  speed: number;
  kind: EnemyKind;
  fireAt: number;
};

class GameScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private reticle!: Phaser.GameObjects.Arc;
  private inputRig!: MobileInput;
  private bullets!: Phaser.Physics.Arcade.Group;
  private enemyBullets!: Phaser.Physics.Arcade.Group;
  private shards!: Phaser.Physics.Arcade.Group;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private enemies: Enemy[] = [];
  private spawnAt = 0;
  private shootAt = 0;
  private dashAt = 0;
  private invulnerableUntil = 0;
  private score = 0;
  private best = Number(localStorage.getItem('pulse-runner-best') ?? 0);
  private hp = 100;
  private energy = 100;
  private wave = 1;
  private running = false;

  constructor() {
    super('game');
  }

  create(): void {
    this.physics.world.setBounds(0, 0, WORLD.width, WORLD.height);
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.createArena();
    this.anims.create({ key: 'runner-idle', frames: this.anims.generateFrameNumbers('runner', { start: 0, end: 1 }), frameRate: 6, repeat: -1 });
    this.anims.create({ key: 'runner-run', frames: this.anims.generateFrameNumbers('runner', { start: 1, end: 3 }), frameRate: 12, repeat: -1 });
    this.anims.create({ key: 'drone-fly', frames: this.anims.generateFrameNumbers('drone', { start: 0, end: 3 }), frameRate: 8, repeat: -1 });

    this.bullets = this.physics.add.group({ classType: Phaser.Physics.Arcade.Image, maxSize: 48 });
    this.enemyBullets = this.physics.add.group({ classType: Phaser.Physics.Arcade.Image, maxSize: 40 });
    this.shards = this.physics.add.group({ classType: Phaser.Physics.Arcade.Image, maxSize: 30 });
    this.enemyGroup = this.physics.add.group();

    this.player = this.physics.add.sprite(WORLD.width / 2, WORLD.height / 2, 'runner', 0);
    this.player.setCollideWorldBounds(true);
    this.player.setCircle(12, 4, 7);
    this.player.play('runner-idle');
    this.reticle = this.add.circle(this.player.x + 36, this.player.y, 4, 0x8cff6b, 0.85);
    this.reticle.setDepth(4);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);

    this.inputRig = new MobileInput(this);
    this.setupCollisions();
    this.updateHud();

    document.querySelector<HTMLButtonElement>('#start-button')!.addEventListener('click', () => this.restart());
  }

  update(time: number, delta: number): void {
    this.inputRig.update();
    if (!this.running) return;

    const dt = delta / 1000;
    this.energy = Math.min(100, this.energy + 16 * dt);
    this.movePlayer(time);

    if (this.inputRig.consumeShoot() || time > this.shootAt) {
      this.shoot(time);
    }

    if (this.inputRig.consumeDash()) {
      this.dash(time);
    }

    if (time > this.spawnAt) {
      this.spawnEnemy(time);
    }

    this.updateEnemies(time, dt);
    this.updateReticle();
    this.updateHud();
  }

  private restart(): void {
    this.enemies.forEach((enemy) => enemy.sprite.destroy());
    this.enemies = [];
    this.enemyGroup.clear(true, true);
    this.bullets.clear(true, true);
    this.enemyBullets.clear(true, true);
    this.shards.clear(true, true);
    this.score = 0;
    this.hp = 100;
    this.energy = 100;
    this.wave = 1;
    this.spawnAt = 0;
    this.shootAt = 0;
    this.dashAt = 0;
    this.running = true;
    this.player.enableBody(true, WORLD.width / 2, WORLD.height / 2, true, true);
    this.player.setAlpha(1);
    this.player.setVelocity(0);
    this.hideMessage();
  }

  private createArena(): void {
    this.add.rectangle(WORLD.width / 2, WORLD.height / 2, WORLD.width, WORLD.height, 0x10151f);
    for (let y = 60; y < WORLD.height; y += 80) {
      for (let x = 40; x < WORLD.width; x += 80) {
        const dot = this.add.circle(x, y, 1.5, 0x2d3d4a, 0.65);
        dot.setDepth(0);
      }
    }

    for (let i = 0; i < 24; i += 1) {
      const x = Phaser.Math.Between(70, WORLD.width - 70);
      const y = Phaser.Math.Between(70, WORLD.height - 70);
      const stripe = this.add.rectangle(x, y, Phaser.Math.Between(38, 90), 4, 0x233543, 0.55);
      stripe.setAngle(Phaser.Math.Between(-35, 35));
    }
  }

  private movePlayer(time: number): void {
    const axis = this.inputRig.state.axis;
    const dashing = time < this.dashAt;
    const speed = dashing ? 560 : 245;
    this.player.setVelocity(axis.x * speed, axis.y * speed);
    this.player.setTint(dashing ? 0xffbf69 : 0xffffff);

    if (axis.lengthSq() > 0.03) {
      this.player.play('runner-run', true);
      this.player.setFlipX(axis.x < -0.05);
    } else {
      this.player.play('runner-idle', true);
    }
  }

  private shoot(time: number): void {
    if (!this.running || time < this.shootAt) return;
    this.shootAt = time + 170;
    const target = this.nearestEnemyVector() ?? new Phaser.Math.Vector2(this.player.flipX ? -1 : 1, 0);
    const bullet = this.bullets.get(this.player.x, this.player.y, 'pulse') as Phaser.Physics.Arcade.Image | null;
    if (!bullet) return;
    bullet.enableBody(true, this.player.x, this.player.y, true, true);
    bullet.setDepth(3);
    bullet.setCircle(8);
    bullet.setData('bornAt', time);
    bullet.setVelocity(target.x * 600, target.y * 600);
    bullet.setRotation(target.angle());
    this.cameras.main.shake(45, 0.002);
  }

  private dash(time: number): void {
    if (time < this.dashAt || this.energy < 28) return;
    this.energy -= 28;
    this.dashAt = time + 180;
    this.invulnerableUntil = time + 240;
    const burst = this.add.circle(this.player.x, this.player.y, 18, 0xffbf69, 0.55);
    burst.setDepth(2);
    this.tweens.add({ targets: burst, scale: 3.4, alpha: 0, duration: 230, onComplete: () => burst.destroy() });
  }

  private spawnEnemy(time: number): void {
    const level = Math.floor(this.score / 900);
    this.wave = 1 + level;
    this.spawnAt = time + Math.max(430, 950 - level * 70);
    const edge = Phaser.Math.Between(0, 3);
    const x = edge === 0 ? 20 : edge === 1 ? WORLD.width - 20 : Phaser.Math.Between(20, WORLD.width - 20);
    const y = edge === 2 ? 20 : edge === 3 ? WORLD.height - 20 : Phaser.Math.Between(20, WORLD.height - 20);
    const roll = Phaser.Math.Between(0, 100);
    const kind: EnemyKind = roll > 82 && this.wave > 2 ? 'brute' : roll > 58 && this.wave > 1 ? 'shooter' : 'chaser';
    const enemy = this.physics.add.sprite(x, y, 'drone', 0);
    enemy.setCircle(13, 3, 5);
    enemy.play('drone-fly');
    enemy.setTint(kind === 'brute' ? 0xff7a59 : kind === 'shooter' ? 0xffd166 : 0xffffff);
    enemy.setDepth(2);
    this.enemyGroup.add(enemy);
    this.enemies.push({
      sprite: enemy,
      hp: kind === 'brute' ? 4 : 2,
      speed: kind === 'brute' ? 95 : kind === 'shooter' ? 120 : 155 + Math.min(70, this.wave * 4),
      kind,
      fireAt: time + Phaser.Math.Between(550, 1200)
    });
  }

  private updateEnemies(time: number, dt: number): void {
    this.enemies = this.enemies.filter((enemy) => enemy.sprite.active);
    for (const enemy of this.enemies) {
      const toPlayer = new Phaser.Math.Vector2(this.player.x - enemy.sprite.x, this.player.y - enemy.sprite.y);
      const distance = Math.max(1, toPlayer.length());
      const direction = toPlayer.scale(1 / distance);
      const keepRange = enemy.kind === 'shooter' && distance < 240;
      enemy.sprite.setVelocity(direction.x * enemy.speed * (keepRange ? -0.45 : 1), direction.y * enemy.speed * (keepRange ? -0.45 : 1));
      enemy.sprite.setFlipX(direction.x < 0);

      if (enemy.kind === 'shooter' && time > enemy.fireAt) {
        enemy.fireAt = time + Phaser.Math.Between(1050, 1450);
        this.enemyShot(enemy.sprite.x, enemy.sprite.y, direction);
      }
    }

    this.bullets.children.each((child) => {
      const bullet = child as Phaser.Physics.Arcade.Image;
      if (time - Number(bullet.getData('bornAt')) > 780) bullet.disableBody(true, true);
      return true;
    });

    this.enemyBullets.children.each((child) => {
      const bullet = child as Phaser.Physics.Arcade.Image;
      if (time - Number(bullet.getData('bornAt')) > 2100) bullet.disableBody(true, true);
      return true;
    });

    this.score += Math.floor(dt * 12);
  }

  private enemyShot(x: number, y: number, direction: Phaser.Math.Vector2): void {
    const shot = this.enemyBullets.get(x, y, 'ember') as Phaser.Physics.Arcade.Image | null;
    if (!shot) return;
    shot.enableBody(true, x, y, true, true);
    shot.setCircle(7);
    shot.setDepth(3);
    shot.setData('bornAt', this.time.now);
    shot.setVelocity(direction.x * 260, direction.y * 260);
  }

  private nearestEnemyVector(): Phaser.Math.Vector2 | null {
    let bestEnemy: Phaser.Physics.Arcade.Sprite | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const enemy of this.enemies) {
      const distance = Phaser.Math.Distance.Squared(this.player.x, this.player.y, enemy.sprite.x, enemy.sprite.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestEnemy = enemy.sprite;
      }
    }

    if (!bestEnemy) return null;
    return new Phaser.Math.Vector2(bestEnemy.x - this.player.x, bestEnemy.y - this.player.y).normalize();
  }

  private setupCollisions(): void {
    this.physics.add.overlap(this.bullets, this.enemyBullets, (bullet, enemyBullet) => {
      (bullet as Phaser.Physics.Arcade.Image).disableBody(true, true);
      (enemyBullet as Phaser.Physics.Arcade.Image).disableBody(true, true);
    });
    this.physics.add.overlap(this.bullets, this.enemyGroup, (bullet, enemySprite) => {
      (bullet as Phaser.Physics.Arcade.Image).disableBody(true, true);
      const enemy = this.enemies.find((candidate) => candidate.sprite === enemySprite);
      if (enemy) this.damageEnemy(enemy, 1);
    });
    this.physics.add.overlap(this.player, this.enemyGroup, (_, enemySprite) => {
      const enemy = this.enemies.find((candidate) => candidate.sprite === enemySprite);
      if (!enemy) return;
      if (this.time.now < this.dashAt) {
        this.damageEnemy(enemy, 2);
      } else {
        this.hurt(enemy.kind === 'brute' ? 22 : 16);
      }
    });
    this.physics.add.overlap(this.player, this.enemyBullets, (_, shot) => {
      (shot as Phaser.Physics.Arcade.Image).disableBody(true, true);
      this.hurt(14);
    });
    this.physics.add.overlap(this.player, this.shards, (_, shard) => {
      (shard as Phaser.Physics.Arcade.Image).disableBody(true, true);
      this.energy = Math.min(100, this.energy + 20);
      this.score += 50;
    });
  }

  private damageEnemy(enemy: Enemy, amount: number): void {
    if (!enemy.sprite.active) return;
    enemy.hp -= amount;
    enemy.sprite.setTintFill(0xffffff);
    this.time.delayedCall(45, () => {
      if (enemy.sprite.active) enemy.sprite.clearTint();
    });
    if (enemy.hp > 0) return;
    this.score += enemy.kind === 'brute' ? 180 : enemy.kind === 'shooter' ? 130 : 90;
    this.dropShard(enemy.sprite.x, enemy.sprite.y);
    const boom = this.add.circle(enemy.sprite.x, enemy.sprite.y, 20, 0x3dd6d0, 0.6);
    this.tweens.add({ targets: boom, scale: 2.1, alpha: 0, duration: 180, onComplete: () => boom.destroy() });
    enemy.sprite.destroy();
  }

  private dropShard(x: number, y: number): void {
    const shard = this.shards.get(x, y, 'shard') as Phaser.Physics.Arcade.Image | null;
    if (!shard) return;
    shard.enableBody(true, x, y, true, true);
    shard.setCircle(7);
    shard.setDepth(2);
    shard.setVelocity(Phaser.Math.Between(-80, 80), Phaser.Math.Between(-80, 80));
    this.tweens.add({ targets: shard, angle: 180, yoyo: true, repeat: -1, duration: 420 });
  }

  private hurt(amount: number): void {
    if (this.time.now < this.invulnerableUntil || !this.running) return;
    this.invulnerableUntil = this.time.now + 550;
    this.hp = Math.max(0, this.hp - amount);
    this.cameras.main.shake(120, 0.008);
    this.player.setAlpha(0.55);
    this.time.delayedCall(140, () => this.player.setAlpha(1));
    if (this.hp <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.running = false;
    this.best = Math.max(this.best, this.score);
    localStorage.setItem('pulse-runner-best', String(this.best));
    this.player.disableBody(false, false);
    this.showMessage('Run Over', `Score ${this.score}. Tap Start for another run.`);
  }

  private updateReticle(): void {
    const vector = this.nearestEnemyVector() ?? new Phaser.Math.Vector2(this.player.flipX ? -1 : 1, 0);
    this.reticle.setPosition(this.player.x + vector.x * 42, this.player.y + vector.y * 42);
  }

  private updateHud(): void {
    document.querySelector('#score')!.textContent = String(this.score);
    document.querySelector('#wave')!.textContent = String(this.wave);
    document.querySelector('#best')!.textContent = String(this.best);
    document.querySelector<HTMLElement>('#hp-meter')!.style.transform = `scaleX(${this.hp / 100})`;
    document.querySelector<HTMLElement>('#energy-meter')!.style.transform = `scaleX(${this.energy / 100})`;
  }

  private hideMessage(): void {
    document.querySelector('#message')!.classList.remove('visible');
  }

  private showMessage(title: string, body: string): void {
    const message = document.querySelector('#message')!;
    message.querySelector('strong')!.textContent = title;
    message.querySelector('span')!.textContent = body;
    message.classList.add('visible');
  }
}

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    this.load.spritesheet('runner', './assets/runner.svg', { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('drone', './assets/drone.svg', { frameWidth: 32, frameHeight: 32 });
    this.load.image('pulse', './assets/pulse.svg');
    this.load.image('ember', './assets/ember.svg');
    this.load.image('shard', './assets/shard.svg');
  }

  create(): void {
    this.scene.start('game');
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#10151f',
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight
  },
  physics: {
    default: 'arcade',
    arcade: {
      debug: false
    }
  },
  render: {
    pixelArt: true,
    antialias: false
  },
  scene: [BootScene, GameScene]
});
