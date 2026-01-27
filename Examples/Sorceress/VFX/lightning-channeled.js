// Channeled Lightning Storm - Accelerates over time
// 🔊 SFX Usage: Channeling sound starts after 500ms delay
const effect = {
  name: 'Lightning Storm (Channeled)',
  damagePerTick: 60,
  castRate: 1000, // Start slow (1 second between bolts)
  manaCost: 15,
  manaPerSecond: 20,
  channelSFXDelay: 500, // Wait 500ms before channeling sound starts
  
  channeling: false,
  channelStart: 0,
  channelX: 0,
  channelY: 0,
  intensity: 0,
  
  cast(x, y) {
    if (!this.channeling) {
      // Start channeling
      this.channeling = true;
      this.channelStart = Date.now();
      this.intensity = 0;
      console.log('⚡ Starting lightning channel');
    }
    
    // Update target position to follow cursor
    this.channelX = x;
    this.channelY = y;
    
    // 🔊 Play channeling SFX (with delay built-in)
    if (typeof playSFX !== 'undefined') playSFX('channel');
    
    // Increase intensity over time (5 seconds to max)
    const elapsed = Date.now() - this.channelStart;
    this.intensity = Math.min(elapsed / 5000, 1); // 0 to 1 over 5 seconds
    
    // Number of bolts increases with intensity
    const boltCount = 1 + Math.floor(this.intensity * 4); // 1 to 5 simultaneous bolts
    const areaSpread = 20 + (this.intensity * 120); // 20px to 140px spread
    
    // Cast multiple bolts at current cursor position
    for (let b = 0; b < boltCount; b++) {
      const offsetX = (Math.random() - 0.5) * areaSpread;
      const offsetY = (Math.random() - 0.5) * areaSpread;
      const boltX = x + offsetX;
      const boltY = y + offsetY;
      
      this.castBolt(boltX, boltY);
    }
  },
  
  stopChannel() {
    this.channeling = false;
    this.intensity = 0;
    console.log('⚡ Lightning channel ended');
    
    // 🔊 Stop channeling SFX
    if (typeof stopChannelingSFX !== 'undefined') stopChannelingSFX();
  },
  
  castBolt(x, y) {
    // Draw lightning bolt from top to target
    const graphics = scene.add.graphics();
    graphics.lineStyle(6, 0xffffff, 1);
    
    const startY = -50;
    const segments = 12;
    
    const points = [{x: x, y: startY}];
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const pointX = x + (Math.random() - 0.5) * 60;
      const pointY = startY + (y - startY) * t;
      points.push({x: pointX, y: pointY});
    }
    
    // Draw bolt
    graphics.beginPath();
    graphics.moveTo(points[0].x, points[0].y);
    points.forEach(p => graphics.lineTo(p.x, p.y));
    graphics.strokePath();
    
    // Glow
    graphics.lineStyle(10, 0x88eeff, 0.5);
    graphics.beginPath();
    graphics.moveTo(points[0].x, points[0].y);
    points.forEach(p => graphics.lineTo(p.x, p.y));
    graphics.strokePath();
    
    // Fade
    scene.tweens.add({
      targets: graphics,
      alpha: 0,
      duration: 150,
      onComplete: () => graphics.destroy()
    });
    
    // Impact
    particles(x, y, {
      count: 25,
      colors: ['#ffffff', '#eeff00'],
      speed: [150, 250],
      angle: [0, 360],
      size: [4, 8],
      life: 400
    });
    
    // Check damage (flat 60 regardless of distance)
    const damageRadius = 60;
    if (scene.dummies) {
      scene.dummies.forEach(dummy => {
        const dist = Phaser.Math.Distance.Between(x, y, dummy.x, dummy.y);
        if (dist < damageRadius) {
          scene.dealDamage(dummy, effect.damagePerTick);
        }
      });
    }
    
    scene.cameras.main.flash(100, 200, 220, 255);
    scene.cameras.main.shake(100, 0.01);
  }
};

