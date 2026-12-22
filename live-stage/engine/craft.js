'use strict';
// A mipmapped sheet of procedural ornaments, drawn once per song.
// Only 3D surfaces in the world use it. All projections and depth are handled by the stage.
function workshop(){
 const S=track.options.detail==='light'?384:768,c=paper(S*4,S*4),r=dice(world.seed+143251);
 const hue=world.hue,hot=world.warm;
 const tone=(h,l,s=78)=>'hsl('+h+' '+s+'% '+l+'%)';
 const warm='#f7c880',ivory='#fff6d3',bronze='#70452d',dark='#19162a',outline='#2b2030';
 const line=(x,y,X,Y,stroke,width=1)=>{
   c.strokeStyle=stroke;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
 };
 const ring=(x,y,R,ink,width=1,fill)=>{
    c.beginPath();c.arc(x,y,R,0,2*Math.PI);
    if(fill){c.fillStyle=fill;c.fill()}
    if(width){c.strokeStyle=ink;c.lineWidth=width;c.stroke()}
 };
 function tile(id,draw){
   c.save();c.setTransform(S/512,0,0,S/512,S*(id%4+.5),S*(Math.floor(id/4)+.5));
   c.beginPath();c.rect(-252,-252,504,504);c.clip();c.lineCap='round';draw();c.restore()
 }
 function radial(x,y,rr,col,alpha){
    c.save();c.globalAlpha=alpha;
    let g=c.createRadialGradient(x,y,0,x,y,rr);
    g.addColorStop(0,col);g.addColorStop(.28,col+'79');g.addColorStop(1,col+'00');
    c.fillStyle=g;c.fillRect(x-rr,y-rr,rr*2,rr*2);c.restore()
 }
 function loop(n,f){
    for(let j=0;j<n;j++){c.save();c.rotate(j*tau/n);f(j);c.restore()}
 }
 function leaf(x,y,rx,ry,rot,col,edge=null,width=1){
    c.beginPath();c.ellipse(x,y,rx,ry,rot,0,tau);c.fillStyle=col;c.fill();
    if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke()}
 }
 tile(0,()=>{
   // The clock contains pierced, individually ruled rings and an enamel numeral band.
   c.textAlign='center';c.textBaseline='middle';
   ring(0,0,235,bronze,14);ring(0,0,240,ivory,2.2);
   ring(0,0,213,outline,41);ring(0,0,230,warm,3);
   ring(0,0,187,warm,2);ring(0,0,177,ivory,1.5);ring(0,0,151,bronze,4);
   loop(120,j=>line(0,-177,0,j%5?-171:-156,j%5?warm:ivory,j%5?1.5:3.6));
   const nums='XII I II III IV V VI VII VIII IX X XI'.split(' ');
   loop(12,j=>{
     c.font='bold 27px Georgia,serif';c.fillStyle=ivory;c.fillText(nums[j],0,-209);
     c.rotate(.262);ring(0,-208,2.7,warm,1.2,warm);
     line(0,-145,0,-65,warm,1.8);
     ring(0,-98,16,warm,1);
     ring(0,-145,4,bronze,2,ivory)
   });
   loop(6,i=>{ring(0,-87,62,warm,1.6);ring(0,-87,58,bronze,1)});
   ring(0,0,48,bronze,7);ring(0,0,51,ivory,2);
   loop(16,i=>line(0,-9,0,-43,warm,i%2?1:3));
   ring(0,0,10,warm,2,ivory);
 });
 tile(1,()=>{
   let petals=world.ribs*2;
   ring(0,0,241,warm,4,dark);
   loop(petals,i=>{
      const angle=tau/petals;
      for(let j=0;j<8;j++){
        const l=27+j*26;
        c.beginPath();c.arc(0,0,l,0,angle);c.arc(0,0,l+25,angle,0,true);
        c.closePath();c.fillStyle=tone((i%5===0?hot:hue)+r()*51,26+36*r(),78);c.fill()
      }
      c.rotate(.5*angle);
      leaf(0,-155,145*Math.sin(angle*.5),77,0,tone(hue+21+57*r(),49),outline,5);
      leaf(0,-166,12,55,0,tone(hot+31*r(),55),warm,2);
      ring(0,-128,6,dark,2,ivory);
      ring(0,-220,5.1,ivory,1,warm);
      line(0,-50,0,-120,ivory,1.4)
   });
   loop(world.ribs,i=>{
     leaf(0,-76,16,50,0,tone(hot+45*r(),58),dark,4);
     leaf(0,-73,7,38,0,'#ffe3a9',bronze,2)
   });
   for(let n of [34,44,120,195,231,243])ring(0,0,n,warm,n===231?4:1);
   ring(0,0,22,warm,3,ivory);radial(0,0,93,'#fff6d7',.62);
   for(let i=0;i<3000;i++)ring(r()*480-240,r()*480-240,.8,'',0,'#ffedce30')
 });
 tile(2,()=>{
   // Tall stained window with lancets, lead dividers and coloured panes.
   c.beginPath();c.moveTo(-197,238);c.lineTo(-197,-45);c.quadraticCurveTo(-196,-188,0,-244);c.quadraticCurveTo(196,-188,197,-45);c.lineTo(197,238);c.closePath();
   c.strokeStyle=warm;c.lineWidth=11;c.stroke();c.clip();c.fillStyle=dark;c.fillRect(-248,-248,496,496);
   for(let j=-5;j<=6;j++)for(let i=-4;i<=4;i++){
     let x=i*55+j%2*27,y=41*j;
     c.fillStyle=tone((r()>.85?hot:hue)+32*r(),19+r()*32);
     c.beginPath();c.moveTo(x,y-40);c.lineTo(x+25,y);c.lineTo(x,y+40);c.lineTo(x-25,y);c.closePath();c.fill()
   }
   for(let x of [-186,-94,0,94,186]){line(x,245,x,-74,dark,13);line(x-4,245,x-4,-75,warm,2)}
   ring(0,-114,106,dark,9);ring(0,-114,100,warm,2);
   c.translate(0,-114);loop(12,()=>leaf(0,-51,10,42,0,ivory,dark,2.2));
   radial(0,0,143,'#ffeeb1',.62)
 });
 tile(3,()=>{
   // An illuminated pendant with a wire cage, cap and hanging cords.
   radial(0,-29,235,'#fd6932',.64);
   let body=c.createRadialGradient(-7,-27,5,0,-31,153);
   body.addColorStop(0,'#fffdf0');body.addColorStop(.55,'#ffe096');body.addColorStop(.92,'#eb6f2a');body.addColorStop(1,'#641924');
   leaf(0,-34,137,154,0,body,bronze,3);
   for(let j=-7;j<=7;j++)line(-119*Math.sqrt(1-j*j/65),-34+j*18,119*Math.sqrt(1-j*j/65),-34+j*18,'#71312362',2);
   for(let i=1;i<5;i++)c.save(),c.beginPath(),c.ellipse(0,-34,29*i,148,0,0,tau),c.strokeStyle='#9f512687',c.lineWidth=2,c.stroke(),c.restore();
   for(let j of [-186,111]){
     c.fillStyle=outline;c.fillRect(-58,j,116,22);line(-55,j+6,55,j+6,warm,4)
   }
   line(0,-231,0,-186,bronze,5);ring(0,148,13,bronze,2,warm);
   for(let j=-4;j<=4;j++)line(0,154,j*4.2,223+r()*11,tone(hot,42+r()*24),3)
 });
 tile(4,()=>{
   // Flowering canopy, made from separate translucent clusters of leaves.
   for(let k=0;k<24;k++){
     let a=k*2.39,d=Math.sqrt(k)*33,x=cos(a)*d,y=sin(a)*d*.73;
     for(let j=0;j<132;j++){
       let angle=r()*tau,rho=Math.sqrt(r())*69;
       let xx=x+cos(angle)*rho,yy=y+sin(angle)*rho*.89;
       leaf(xx,yy,4+12*r(),2.3+5*r(),angle+1,tone(326+31*r(),39+32*r()-yy*.105,40+28*r()))
     }
   }
   for(let j=0;j<295;j++){
     let angle=r()*tau,rho=Math.sqrt(r())*207;
     c.save();c.translate(cos(angle)*rho,sin(angle)*rho*.75);
     c.rotate(r()*3);c.scale(.49+.69*r(),.47+.67*r());
     loop(5,()=>leaf(0,4,2.6,4.2,0,tone(339+r()*15,73+26*r(),92)));
     ring(0,0,1.4,'',0,warm);c.restore()
   }
 });
 tile(5,()=>{
   for(let k=0;k<16;k++){
    let rot=r()*tau;
    c.save();c.rotate(rot);
    for(let j=0;j<11;j++){
     let x=j*14;
     line(x,0,x+15,0,'#1e3c42',2);
     let side=j%2?-1:1;
     leaf(x+45,side*21,35+r()*28,5+3*r(),side*.47,tone(158+29*r(),16+r()*34,45))
    }
    c.restore()
   }
 });
 tile(6,()=>{
   radial(0,0,219,'#fff1b0',.74);radial(0,0,104,'#ffcb6e',.87);radial(0,0,56,'#ffffff',1);
   loop(8,i=>{line(0,0,0,i%2?42:181,'#fff6e0a6',i%2?1.25:2.8)});
   ring(0,0,14,'',0,'#ffffff')
 });
 tile(7,()=>{
  for(let j=0;j<48;j++){
   const h=r()*2.6;
   let g=c.createLinearGradient(0,-248,0,244);
   g.addColorStop(0,'#fff8d3bc');g.addColorStop(.62,'#fff2ee44');g.addColorStop(1,'#fff7de00');
   c.fillStyle=g;c.globalAlpha=.12+r()*.32;
   const x=r()*2-1;
   c.beginPath();c.moveTo(x*25,-238);c.lineTo((x-.11)*178,244);c.lineTo((x+.09)*178,244);c.lineTo(x*25+h,-238);c.fill();
  }
 });

 tile(8,()=>{
  // Celestial instrument.
  for(let n of [51,87,90,118,144,163,202,207,228,233,242])ring(0,0,n,n===163?ivory:warm,n===228?3:1.5);
  loop(144,i=>line(0,-228,0,-(i%12===0?207:i%3===0?214:222),ivory,i%3?1:2));
  loop(12,j=>{
    ring(0,-184,8,ivory,2,outline);ring(0,-184,j%2?3:5,warm,1,ivory);
    line(0,-173,0,-100,warm,1);
    c.rotate(PI/12);ring(0,-104,46,warm,1);
    line(0,-166,0,-144,ivory,5)
  });
  for(let i=0;i<250;i++){
   let a=r()*tau,d=195*Math.sqrt(r());ring(d*cos(a),d*sin(a),.6+r()*2,'',0,ivory)
  }
  radial(0,0,118,'#ffd886',.7);ring(0,0,31,'',0,'#fff4bf')
 });
 tile(9,()=>{
  // Facades with recessed balcony shadows, alternating sign lights and room lights.
  c.fillStyle='#11142a';c.fillRect(-252,-252,504,504);
  for(let j=0;j<29;j++){
   for(let k=0;k<12;k++){
    let x=-249+k*42,y=-242+j*17;
    c.fillStyle=r()>.63?(r()>.47?tone(hot,60+r()*22):tone(hue,43+r()*33)):tone(hue,9+r()*13,40);
    c.fillRect(x,y,39,12);
    c.fillStyle='#11152c89';c.fillRect(x,y+6,39,6);
    c.fillStyle=dark;c.fillRect(x+18,y,2,13);
   }
   line(-251,-244+17*j,251,-244+17*j,'#405269',1.6)
  }
 });
 tile(10,()=>{
  // Circular inlay on the floor.
  for(let d of [94,107,108,122,140,156,183,187,218,236,241])ring(0,0,d,d%2?ivory:warm,d===236?3.5:1.4);
  loop(32,j=>{
   c.beginPath();c.moveTo(0,-199);c.quadraticCurveTo(25,-162,0,-126);c.quadraticCurveTo(-25,-162,0,-199);c.strokeStyle=warm;c.lineWidth=2.2;c.stroke();
   ring(0,-208,4,ivory,1,warm);
   line(0,-231,0,-222,warm,3);line(0,-106,0,-79,ivory,1.6);
   c.rotate(PI/32);line(0,-225,0,-102,'#ffd795a4',1.4)
  })
 });
 tile(11,()=>{
   for(let i=0;i<20;i++){
     c.save();c.translate(-240+i*24,230);
     const h=125+r()*270;c.rotate(.69*r()-.345);
     line(0,0,0,-h,tone(133,43,29),3);
     for(let j=0;j<7;j++)leaf(0,-h+j*16,8,18,j%2?.47:-.47,tone(hot+28*r(),51+r()*32),ivory,.8);
     c.restore()
   }
 });
 tile(12,()=>{
   loop(6,i=>{
    line(0,0,0,226,ivory,8);
    for(let j=0;j<8;j++)for(let s of [-1,1]){
     let y=24+j*23,x=j%3===2?53:24;
     line(0,y,s*x,y+x*.67,ivory,5);
     ring(s*x,y+x*.67,5,warm,2,ivory)
    }
   })
 });
 tile(13,()=>{
   let col=ivory;
   c.strokeStyle=col;c.lineWidth=6;
   c.beginPath();c.moveTo(-108,0);c.quadraticCurveTo(3,-136,94,-170);c.stroke();
   line(-108,-5,-108,123,col,8);line(94,-169,94,30,col,8);
   leaf(-156,130,54,31,-.45,col);leaf(46,40,54,31,-.45,col)
 });
 tile(14,()=>{
   for(let j=0;j<30;j++) {
    let v=(j-15)*16,rho=1.5+r()*2.5;
    line(-246,v,246,v,tone(hot,21+9*r(),43),rho);
    for(let i=0;i<5;i++){let start=r()*384-210;line(start,v+3,start+r()*86,v+4,tone(hot,56+r()*28),1)}
   }
 });
 tile(15,()=>{
   let g=c.createLinearGradient(0,-230,0,220);
   g.addColorStop(0,'#f8de9e');g.addColorStop(1,'#a95c29');
   c.fillStyle=g;c.strokeStyle=outline;c.lineWidth=4;
   c.beginPath();c.moveTo(-215,132);c.quadraticCurveTo(-92,32,-77,-194);c.quadraticCurveTo(-55,-238,0,-242);c.quadraticCurveTo(55,-238,77,-194);c.quadraticCurveTo(92,32,215,132);c.closePath();c.fill();c.stroke();
   leaf(0,132,220,42,0,dark,warm,8);ring(0,132,28,bronze,4,ivory)
 });
 return texture(c.canvas)
}
