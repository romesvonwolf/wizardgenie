import Phaser from 'phaser';

export default class GameScene extends Phaser.Scene {
    constructor() {
        super('GameScene');
        this.player = null;
        this.cursors = null;
        this.keys = null;
        this.playerSpeed = 200;
        this.isMovingToClick = false;
        this.targetClickPos = { x: 0, y: 0 };
        this.mouseAngle = 0;
    }

    preload() {
        console.log('🎮 Loading Mousington ARPG...');
    }

    create() {
        console.log('✅ Creating Diablo-style game scene...');
        
        // Hide loading screen
        const loading = document.querySelector('.loading');
        if (loading) {
            loading.style.display = 'none';
        }
        
        // Background - dark ground/dungeon floor (isometric grid placeholder)
        const bg = this.add.rectangle(512, 384, 1024, 768, 0x1a1a1a).setOrigin(0.5);
        
        // Create simple isometric grid pattern
        const graphics = this.add.graphics();
        graphics.lineStyle(1, 0x333333, 0.3);
        
        // Draw diamond grid (isometric tiles)
        const tileSize = 64;
        const rows = 20;
        const cols = 20;
        
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const x = (col - row) * (tileSize / 2) + 512;
                const y = (col + row) * (tileSize / 4) + 100;
                
                // Draw diamond tile
                graphics.beginPath();
                graphics.moveTo(x, y);
                graphics.lineTo(x + tileSize / 2, y + tileSize / 4);
                graphics.lineTo(x, y + tileSize / 2);
                graphics.lineTo(x - tileSize / 2, y + tileSize / 4);
                graphics.closePath();
                graphics.strokePath();
            }
        }
        
        graphics.setDepth(-1);

        // Player character (placeholder: circle with direction indicator)
        this.player = this.add.container(512, 384);
        
        // Body (blue circle)
        const playerBody = this.add.circle(0, 0, 16, 0x4488ff);
        
        // Direction indicator (shows where player is facing)
        const playerDirection = this.add.triangle(0, -8, 0, -8, -6, 4, 6, 4, 0xffff00);
        playerDirection.setOrigin(0.5);
        
        // Add both to container
        this.player.add([playerBody, playerDirection]);
        this.player.body = playerBody;
        this.player.direction = playerDirection;
        
        // Enable physics on player container
        this.physics.add.existing(this.player);
        this.player.body.setCircle(16);
        this.player.body.setCollideWorldBounds(true);

        // UI - Simple position display
        this.posText = this.add.text(20, 20, 'Position: (0, 0)', {
            fontFamily: 'Courier New',
            fontSize: '16px',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3
        }).setDepth(100).setScrollFactor(0);
        
        this.angleText = this.add.text(20, 45, 'Facing: 0°', {
            fontFamily: 'Courier New',
            fontSize: '16px',
            color: '#ffff00',
            stroke: '#000000',
            strokeThickness: 3
        }).setDepth(100).setScrollFactor(0);

        // Input handling
        this.cursors = this.input.keyboard.createCursorKeys();
        this.keys = this.input.keyboard.addKeys('W,S,A,D,R');
        
        // Mouse click-to-move
        this.input.on('pointerdown', this.handleClick, this);
        this.input.mouse.disableContextMenu();
        
        // Camera setup - follows player with smooth lerp
        this.cameras.main.setBounds(-500, -500, 2024, 1768);
        this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
        this.cameras.main.setZoom(1);
        
        console.log('🎮 Diablo-style ARPG ready!');
        console.log('📍 Click to move | WASD for direct control | Mouse rotates character');
    }

    handleClick(pointer) {
        // Click anywhere to move there (Diablo-style)
        this.targetClickPos.x = pointer.worldX;
        this.targetClickPos.y = pointer.worldY;
        this.isMovingToClick = true;
        
        // Visual feedback - draw click marker
        const marker = this.add.circle(pointer.worldX, pointer.worldY, 8, 0x00ff00, 0.5);
        this.tweens.add({
            targets: marker,
            alpha: 0,
            scale: 2,
            duration: 500,
            onComplete: () => marker.destroy()
        });
    }

    update(time, delta) {
        const dt = delta / 1000;

        // Handle player movement (WASD or click-to-move)
        this.handlePlayerMovement(dt);
        
        // Calculate angle to mouse cursor (character always faces mouse)
        const mouseX = this.input.activePointer.worldX;
        const mouseY = this.input.activePointer.worldY;
        this.mouseAngle = Phaser.Math.Angle.Between(this.player.x, this.player.y, mouseX, mouseY);
        
        // Rotate player to face mouse
        this.player.direction.setAngle(Phaser.Math.RadToDeg(this.mouseAngle) + 90);
        
        // Update UI
        this.updateUI();
    }

    handlePlayerMovement(dt) {
        let velocityX = 0;
        let velocityY = 0;
        
        // WASD input (takes priority over click-to-move)
        if (this.keys.W.isDown) velocityY -= 1;
        if (this.keys.S.isDown) velocityY += 1;
        if (this.keys.A.isDown) velocityX -= 1;
        if (this.keys.D.isDown) velocityX += 1;
        
        // Click-to-move (only if no WASD input)
        if ((velocityX === 0 && velocityY === 0) && this.isMovingToClick) {
            const dx = this.targetClickPos.x - this.player.x;
            const dy = this.targetClickPos.y - this.player.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance > 10) {
                // Move towards target
                velocityX = dx / distance;
                velocityY = dy / distance;
            } else {
                // Reached destination
                this.isMovingToClick = false;
            }
        }
        
        // Apply movement
        if (velocityX !== 0 || velocityY !== 0) {
            // Normalize diagonal movement
            const magnitude = Math.sqrt(velocityX * velocityX + velocityY * velocityY);
            if (magnitude > 1) {
                velocityX /= magnitude;
                velocityY /= magnitude;
            }
            
            this.player.body.setVelocity(
                velocityX * this.playerSpeed,
                velocityY * this.playerSpeed
            );
            
            // Stop click-to-move when using WASD
            if (this.keys.W.isDown || this.keys.S.isDown || this.keys.A.isDown || this.keys.D.isDown) {
                this.isMovingToClick = false;
            }
        } else {
            // Smooth deceleration (Diablo-style)
            this.player.body.setVelocity(
                Phaser.Math.Linear(this.player.body.velocity.x, 0, 1000 * dt),
                Phaser.Math.Linear(this.player.body.velocity.y, 0, 1000 * dt)
            );
        }
    }

    updateUI() {
        // Update position display
        const x = Math.round(this.player.x);
        const y = Math.round(this.player.y);
        this.posText.setText(`Position: (${x}, ${y})`);
        
        // Update facing angle
        const degrees = Math.round(Phaser.Math.RadToDeg(this.mouseAngle));
        this.angleText.setText(`Facing: ${degrees}°`);
    }
}

