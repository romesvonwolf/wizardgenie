// Continuous Laser Beam - Straight line with fixed range
const effect = {
  name: 'Laser Beam (Continuous)',
  damagePerTick: 22, // Damage per 100ms
  tickRate: 100, // Damage every 100ms
  castRate: 50, // Can fire rapidly
  beamWidth: 8,
  beamRange: 400, // Fixed beam distance
  manaCost: 5, // Mana per cast (rapid fire adds up!)
  
  cast(targetX, targetY) {
    const playerX = scene.playerX;
    const playerY = scene.playerY;
    
    // Calculate beam direction and fixed endpoint
    const dx = targetX - playerX;
    const dy = targetY - playerY;
    const angle = Math.atan2(dy, dx);
    
    // Beam endpoint at fixed range
    let beamEndX = playerX + Math.cos(angle) * effect.beamRange;
    let beamEndY = playerY + Math.sin(angle) * effect.beamRange;
    let hitDummy = null;
    
    // Check for first dummy hit along beam path
    let closestHit = effect.beamRange;
    
    if (scene.dummies) {
      for (const dummy of scene.dummies) {
        const dummyDist = Phaser.Math.Distance.Between(playerX, playerY, dummy.x, dummy.y);
        
        // Check if dummy is within beam range
        if (dummyDist > effect.beamRange) continue;
        
        // Check if dummy is in beam path (perpendicular distance check)
        const toX = dummy.x - playerX;
        const toY = dummy.y - playerY;
        const dotProduct = toX * Math.cos(angle) + toY * Math.sin(angle);
        
        if (dotProduct > 0 && dotProduct < effect.beamRange) {
          const perpX = toX - Math.cos(angle) * dotProduct;
          const perpY = toY - Math.sin(angle) * dotProduct;
          const perpDist = Math.sqrt(perpX * perpX + perpY * perpY);
          
          // Check if dummy is close enough to beam (just use dummy radius, not beam width)
          if (perpDist < dummy.size) {
            if (dummyDist < closestHit) {
              closestHit = dummyDist;
              hitDummy = dummy;
              // Stop beam at surface of dummy (not center)
              const surfaceDistance = dummyDist - dummy.size;
              beamEndX = playerX + Math.cos(angle) * surfaceDistance;
              beamEndY = playerY + Math.sin(angle) * surfaceDistance;
            }
          }
        }
      }
    }
    
    // Draw laser beam (solid line like lightning bolt)
    const graphics = scene.add.graphics();
    
    // Bright red core
    graphics.lineStyle(6, 0xff0000, 1);
    graphics.beginPath();
    graphics.moveTo(playerX, playerY);
    graphics.lineTo(beamEndX, beamEndY);
    graphics.strokePath();
    
    // White hot center
    graphics.lineStyle(3, 0xffffff, 1);
    graphics.beginPath();
    graphics.moveTo(playerX, playerY);
    graphics.lineTo(beamEndX, beamEndY);
    graphics.strokePath();
    
    // Orange glow
    graphics.lineStyle(12, 0xff8800, 0.3);
    graphics.beginPath();
    graphics.moveTo(playerX, playerY);
    graphics.lineTo(beamEndX, beamEndY);
    graphics.strokePath();
    
    // Fade out beam
    scene.tweens.add({
      targets: graphics,
      alpha: 0,
      duration: 150,
      onComplete: () => graphics.destroy()
    });
    
    // Sparks along beam
    const sparkCount = 8;
    for (let i = 0; i < sparkCount; i++) {
      const t = i / sparkCount;
      const sx = playerX + (beamEndX - playerX) * t;
      const sy = playerY + (beamEndY - playerY) * t;
      
      particles(sx, sy, {
        count: 3,
        colors: ['#ffff00', '#ffffff'],
        speed: [20, 50],
        angle: [0, 360],
        size: [1, 3],
        life: 200
      });
    }
    
    // Impact at beam endpoint
    if (hitDummy) {
      // Hit sparks
      particles(beamEndX, beamEndY, {
        count: 15,
        colors: ['#ffffff', '#ff4444'],
        speed: [80, 150],
        angle: [0, 360],
        size: [2, 5],
        life: 300
      });
      
      // Deal continuous damage
      if (!hitDummy.lastLaserHit || Date.now() - hitDummy.lastLaserHit > effect.tickRate) {
        scene.dealDamage(hitDummy, effect.damagePerTick);
        hitDummy.lastLaserHit = Date.now();
      }
      
      // Visual burn effect
      const burnGlow = scene.add.circle(hitDummy.x, hitDummy.y, hitDummy.size + 5, 0xff4400, 0.6);
      scene.tweens.add({
        targets: burnGlow,
        alpha: 0,
        duration: 200,
        onComplete: () => burnGlow.destroy()
      });
    } else {
      // Miss - impact sparks at endpoint
      particles(beamEndX, beamEndY, {
        count: 8,
        colors: ['#ff8800', '#ff4400'],
        speed: [50, 100],
        angle: [0, 360],
        size: [2, 4],
        life: 250
      });
    }
  }
};

