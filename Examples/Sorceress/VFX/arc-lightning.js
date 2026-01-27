// Arc Lightning - Chains to nearby enemies with jagged bolts
const effect = {
  name: 'Arc Lightning',
  damage: 40,
  castRate: 300, // Faster casting
  manaCost: 10, // Half the mana cost
  chainRange: 150, // How far it can jump to next target
  maxChains: 4,
  
  cast(targetX, targetY) {
    const playerX = scene.playerX;
    const playerY = scene.playerY;
    
    // Find closest dummy to cursor
    const firstTarget = {
      x: targetX,
      y: targetY,
      dummy: null
    };
    
    if (scene.dummies) {
      let closestDist = 100; // Within 100px of cursor
      
      for (const dummy of scene.dummies) {
        const dist = Phaser.Math.Distance.Between(targetX, targetY, dummy.x, dummy.y);
        if (dist < closestDist) {
          closestDist = dist;
          firstTarget.x = dummy.x;
          firstTarget.y = dummy.y;
          firstTarget.dummy = dummy;
        }
      }
    }
    
    // Draw initial arc to first target
    this.drawArc(playerX, playerY, firstTarget.x, firstTarget.y);
    
    // Deal damage and chain
    const hitDummies = [];
    if (firstTarget.dummy) {
      hitDummies.push(firstTarget.dummy);
      scene.dealDamage(firstTarget.dummy, effect.damage);
      
      // Chain to nearby enemies
      let currentTarget = firstTarget.dummy;
      let chainCount = 0;
      
      while (chainCount < effect.maxChains && scene.dummies) {
        let nextTarget = null;
        let closestDist = effect.chainRange;
        
        for (const dummy of scene.dummies) {
          if (hitDummies.includes(dummy)) continue; // Already hit
          
          const dist = Phaser.Math.Distance.Between(currentTarget.x, currentTarget.y, dummy.x, dummy.y);
          if (dist < closestDist) {
            closestDist = dist;
            nextTarget = dummy;
          }
        }
        
        if (nextTarget) {
          // Draw chain arc
          this.drawArc(currentTarget.x, currentTarget.y, nextTarget.x, nextTarget.y, true);
          
          // Damage decreases with each chain (80% of previous)
          const chainDamage = Math.floor(effect.damage * Math.pow(0.8, chainCount + 1));
          scene.dealDamage(nextTarget, chainDamage);
          
          hitDummies.push(nextTarget);
          currentTarget = nextTarget;
          chainCount++;
        } else {
          break; // No more targets in range
        }
      }
      
      console.log(`⚡ Arc hit ${hitDummies.length} targets`);
    }
    
    // Impact particles at all hit points
    hitDummies.forEach(dummy => {
      particles(dummy.x, dummy.y, {
        count: 20,
        colors: ['#ffffff', '#eeff00', '#88ccff'],
        speed: [80, 150],
        angle: [0, 360],
        size: [3, 6],
        life: 400
      });
    });
  },
  
  drawArc(x1, y1, x2, y2, isChain = false) {
    const graphics = scene.add.graphics();
    
    // Jagged lightning bolt (like channeled lightning)
    const distance = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    const segments = Math.floor(distance / 40) + 3;
    
    const points = [{x: x1, y: y1}];
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      // Jagged offset
      const baseX = x1 + (x2 - x1) * t;
      const baseY = y1 + (y2 - y1) * t;
      const perpAngle = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
      const wobble = (Math.random() - 0.5) * 40;
      
      points.push({
        x: baseX + Math.cos(perpAngle) * wobble,
        y: baseY + Math.sin(perpAngle) * wobble
      });
    }
    
    const color = isChain ? 0x88eeff : 0xffffff;
    const thickness = isChain ? 4 : 6;
    
    // Draw main bolt
    graphics.lineStyle(thickness, color, 1);
    graphics.beginPath();
    graphics.moveTo(points[0].x, points[0].y);
    points.forEach(p => graphics.lineTo(p.x, p.y));
    graphics.strokePath();
    
    // Glow
    graphics.lineStyle(thickness * 2, color, 0.4);
    graphics.beginPath();
    graphics.moveTo(points[0].x, points[0].y);
    points.forEach(p => graphics.lineTo(p.x, p.y));
    graphics.strokePath();
    
    // Fade out
    scene.tweens.add({
      targets: graphics,
      alpha: 0,
      duration: isChain ? 180 : 220,
      onComplete: () => graphics.destroy()
    });
    
    // Sparks at key points
    for (let i = 0; i < points.length; i += 2) {
      const point = points[i];
      particles(point.x, point.y, {
        count: 4,
        colors: ['#ffffff', '#eeff00'],
        speed: [40, 80],
        angle: [0, 360],
        size: [2, 4],
        life: 250
      });
    }
  }
};

