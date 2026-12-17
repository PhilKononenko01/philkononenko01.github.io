const root=document.documentElement
let canvas=document.querySelector('canvas')
let ribbonGL=createRibbonGL(canvas)
if(!ribbonGL&&!canvas.getContext('2d')){
 const fallback=canvas.cloneNode(true)
 canvas.replaceWith(fallback)
 canvas=fallback
}
const ctx=ribbonGL?null:canvas.getContext('2d')
if(ribbonGL){
 canvas.addEventListener('webglcontextlost',event=>event.preventDefault())
 canvas.addEventListener('webglcontextrestored',()=>{
  ribbonGL=createRibbonGL(canvas)||ribbonGL
  heroDirty=true
  requestFrame()
 })
}
const {sin,cos,PI}=Math
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const theme=document.querySelector('#theme'), motion=document.querySelector('#motion')
const paletteButtons=[...document.querySelectorAll('#palettes button')]
let hot,cool,sea
function setPalette(name){
 root.dataset.palette=name
 const style=getComputedStyle(root)
 hot=style.getPropertyValue('--hot').trim()
 cool=style.getPropertyValue('--cool').trim()
 sea=style.getPropertyValue('--sea').trim()
 paletteButtons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.palette===name))
}
setPalette(localStorage.palette||'ember')
paletteButtons.forEach(button=>button.onclick=()=>{
 setPalette(localStorage.palette=button.dataset.palette)
 document.querySelector('#palettes').hidePopover()
 draw()
 scenes.forEach(scene=>scene.invalidate())
})
let paused=reduced, angle=0, t=0, visible=true
root.classList.toggle('light',localStorage.theme==='light')
theme.onclick=()=>{
 localStorage.theme=root.classList.toggle('light')?'light':'dark'
 draw()
}
// Keep touch controls beside the artwork instead of over the article text.
const projectTools=document.querySelector('#work>.tools')
for(const art of document.querySelectorAll('.scene .art')){
 const captionRow=document.createElement('div')
 captionRow.className='art-caption'
 captionRow.append(art.querySelector('small').cloneNode(true),projectTools.cloneNode(true))
 art.after(captionRow)
}
const playbacks=document.querySelectorAll('.playback')
function label(){
 motion.textContent=paused?'Play':'Pause'
 motion.classList.toggle('is-paused',paused)
 for(const playback of playbacks){
  playback.classList.toggle('is-paused',paused)
  playback.title=paused?'Play animations':'Pause animations'
  playback.setAttribute('aria-label',playback.title)
 }
}
label()
motion.onclick=()=>{paused=!paused;label();queueScroll()}
for(const playback of playbacks)playback.onclick=motion.onclick
let dragStartX=0,dragAngle=0
canvas.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return
 dragStartX=e.clientX
 dragAngle=angle
 canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove=e=>{
 if(!e.isPrimary||!canvas.hasPointerCapture(e.pointerId))return
 angle=dragAngle+(e.clientX-dragStartX)*.012
 heroDirty=true
 requestFrame()
}
const cursor={x:0,y:0},heroPointer={x:0,y:0}
let heroProgress=0,renderedProgress=0
const hero=document.querySelector('.hero')
hero.addEventListener('pointermove',event=>{
 if(event.pointerType==='touch'||reduced||paused)return
 const rect=hero.getBoundingClientRect()
 cursor.x=2*(event.clientX-rect.left)/rect.width-1
 cursor.y=2*(event.clientY-rect.top)/rect.height-1
})
hero.addEventListener('pointerleave',()=>{cursor.x=cursor.y=0})
canvas.addEventListener('keydown',e=>{
 if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
 e.preventDefault()
 angle+=e.key==='ArrowRight'?.16:-.16
 draw()
})
function createRibbonGL(screen){
 try{
  const gl=screen.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,depth:false,stencil:false})
  if(!gl)return null
  const program=gl.createProgram()
  const sources=[`
   precision highp float;
   attribute vec3 strand;
   uniform vec2 viewport;
   uniform vec4 motion;
   uniform vec4 rotation;
   uniform vec3 hotColor,edgeColor;
   uniform float light;
   varying vec4 color;
   varying float across;
   varying float radius;
   vec2 project(float u,float j){
    float p=motion.y,t=motion.x,v=2.0*j/26.0-1.0;
    float c1=cos(u),s1=sin(u),c2=cos(2.0*u),s2=sin(2.0*u);
    float x=(s1+2.0*s2)*(1.0-p*.23)+p*(u/3.141592653589793-1.0)*2.2;
    float y=(c1-2.0*c2)*(1.0-p*.46)+p*.3*sin(u*4.0+t*.15);
    float z=-sin(3.0*u)*(1.0-p*.32);
    float dx=c1+4.0*c2,dy=-s1+4.0*s2,dz=-3.0*cos(3.0*u);
    float len=length(vec2(dx,dy)),total=length(vec2(len,dz));
    float nx=-dy/len,ny=dx/len,bx=-dz*ny/total,by=dz*nx/total,bz=len/total;
    float phase=2.0*u+t*.12,cp=cos(phase),sp=sin(phase);
    float width=(.65+.11*sin(3.0*u+t*.22))*(1.0+p*.27);
    float pleat=.075*cos(v*7.5+3.0*u-t*.35)+.14*(1.0-v*v);
    float a=v*width+.045*sin(5.0*u-t*.36);
    float n=cp*a-sp*pleat,m=sp*a+cp*pleat;
    float px=x+nx*n+bx*m,py=y+ny*n+by*m,pz=z+bz*m;
    float ca=cos(rotation.x),sa=sin(rotation.x),cb=cos(rotation.y),sb=sin(rotation.y);
    float X=px*ca+pz*sa,Z=pz*ca-px*sa,Y=py*cb-Z*sb;
    float depth=motion.z*(1.0+(Z*cb+py*sb)*.035);
    float cr=cos(rotation.z),sr=sin(rotation.z);
    return viewport*vec2(.5,.47)+depth*vec2(X*cr-Y*sr,X*sr+Y*cr);
   }
   void main(){
    float u=strand.x*6.283185307179586/128.0,j=strand.y;
    vec2 point=project(u,j);
    vec2 before=project(max(0.0,strand.x-1.0)*6.283185307179586/128.0,j);
    vec2 after=project(min(128.0,strand.x+1.0)*6.283185307179586/128.0,j);
    vec2 tangent=normalize(after-before);
    radius=max(1.2,viewport.x/515.0)*(mod(j,7.0)<.5?1.36:.9)*.5;
    across=strand.z*(radius+1.0);
    point+=vec2(-tangent.y,tangent.x)*across;
    gl_Position=vec4(point/viewport*vec2(2.0,-2.0)+vec2(-1.0,1.0),0.0,1.0);
    color=vec4(j>=22.0&&j<=23.0?edgeColor:hotColor,(light>.5?.72:.94)*(.71+.29*cos(j*.63-motion.x)));
   }`, `
   precision mediump float;
   varying vec4 color;
   varying float across;
   varying float radius;
   void main(){
    float alpha=color.a*(1.0-smoothstep(radius-.5,radius+.5,abs(across)));
    gl_FragColor=vec4(color.rgb*alpha,alpha);
   }`]
  sources.forEach((source,i)=>{
   const shader=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER)
   gl.shaderSource(shader,source)
   gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Ribbon shader')
   gl.attachShader(program,shader)
  })
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Ribbon program')
  gl.useProgram(program)
  // Duplicate endpoints separate the strands within one triangle strip.
  const vertices=new Float32Array(27*(129*2+2)*3)
  let offset=0
  function vertex(k,j,side){
   vertices[offset++]=k
   vertices[offset++]=j
   vertices[offset++]=side
  }
  for(let j=0;j<27;j++){
   vertex(0,j,-1)
   for(let k=0;k<=128;k++){
    vertex(k,j,-1)
    vertex(k,j,1)
   }
   vertex(128,j,1)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
  const attribute=gl.getAttribLocation(program,'strand')
  gl.enableVertexAttribArray(attribute)
  gl.vertexAttribPointer(attribute,3,gl.FLOAT,false,0,0)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  const uniforms=Object.fromEntries(['viewport','motion','rotation','hotColor','edgeColor','light'].map(name=>[name,gl.getUniformLocation(program,name)]))
  const rgb=value=>[1,3,5].map(start=>parseInt(value.slice(start,start+2),16)/255)
  return (w,h,time,p,turn,tilt,roll,scale,light,hot,edge)=>{
   gl.viewport(0,0,w,h)
   gl.clear(gl.COLOR_BUFFER_BIT)
   gl.uniform2f(uniforms.viewport,w,h)
   gl.uniform4f(uniforms.motion,time,p,scale,0)
   gl.uniform4f(uniforms.rotation,turn,tilt,roll,0)
   gl.uniform1f(uniforms.light,light?1:0)
   gl.uniform3fv(uniforms.hotColor,rgb(hot))
   gl.uniform3fv(uniforms.edgeColor,rgb(edge))
   gl.drawArrays(gl.TRIANGLE_STRIP,0,vertices.length/3)
  }
 }catch{return null}
}
// Project each cross-section once, then connect its points into continuous strands.
const samples=128, strands=27
const positions=new Float32Array((samples+1)*strands*2)
const twists=Array.from({length:strands},(_,j)=>{
 const v=2*j/(strands-1)-1
 return {v,x:cos(v*7.5),y:sin(v*7.5)}
})
function draw(){
 const w=canvas.width,h=canvas.height
 if(!w||!h)return
 const light=root.classList.contains('light')
 renderedProgress+=(heroProgress-renderedProgress)*.16
 const p=renderedProgress,turn=angle-.13+.22*sin(t*.19)+heroPointer.x*.16
 const tilt=.4+.12*cos(t*.23)+heroPointer.y*.1
 const ca=cos(turn),sa=sin(turn),cb=cos(tilt),sb=sin(tilt)
 const roll=-.3+p*.35,cr=cos(roll),sr=sin(roll)
 const scale=Math.min(w/7.8,h/7.5)*(1-p*.09)
 if(ribbonGL){
  ribbonGL(w,h,t,p,turn,tilt,roll,scale,light,hot,light?sea:cool)
  return
 }
 for(let k=0;k<=samples;k++){
  const u=k*2*PI/samples
  const c1=cos(u),s1=sin(u),c2=cos(2*u),s2=sin(2*u)
  const x=(s1+2*s2)*(1-p*.23)+p*(u/PI-1)*2.2
  const y=(c1-2*c2)*(1-p*.46)+p*.3*sin(u*4+t*.15)
  const z=-sin(3*u)*(1-p*.32)
  const dx=c1+4*c2,dy=-s1+4*s2,dz=-3*cos(3*u)
  const len=Math.hypot(dx,dy),total=Math.hypot(len,dz)
  const nx=-dy/len,ny=dx/len,bx=-dz*ny/total,by=dz*nx/total,bz=len/total
  const phase=2*u+t*.12,cp=cos(phase),sp=sin(phase)
  const width=(.65+.11*sin(3*u+t*.22))*(1+p*.27)
  const wave=.045*sin(5*u-t*.36)
  const a=cos(3*u-t*.35),b=sin(3*u-t*.35)
  for(let j=0;j<strands;j++){
   const twist=twists[j],v=twist.v
   const pleat=.075*(twist.x*a-twist.y*b)+.14*(1-v*v)
   const across=v*width+wave
   const n=cp*across-sp*pleat,m=sp*across+cp*pleat
   const px=x+nx*n+bx*m,py=y+ny*n+by*m,pz=z+bz*m
   const X=px*ca+pz*sa,Z=pz*ca-px*sa,Y=py*cb-Z*sb
   const depth=scale*(1+(Z*cb+py*sb)*.035)
   const off=2*(j*(samples+1)+k)
   positions[off]=w*.5+depth*(X*cr-Y*sr)
   positions[off+1]=h*.47+depth*(X*sr+Y*cr)
  }
 }
 ctx.clearRect(0,0,w,h)
 ctx.globalCompositeOperation='source-over'
 const edge=light?sea:cool
 
 for(let j=0;j<strands;j++){
  let off=2*j*(samples+1)
  ctx.beginPath()
  ctx.moveTo(positions[off],positions[off+1])
  for(let k=1;k<=samples;k++){
   off+=2
   ctx.lineTo(positions[off],positions[off+1])
  }
  ctx.strokeStyle=j>=22&&j<=23?edge:hot
  ctx.globalAlpha=(light?.72:.94)*(.71+.29*cos(j*.63-t))
  ctx.lineWidth=Math.max(1.2,w/515)*(j%7===0?1.36:.9)
  ctx.stroke()
 }
 ctx.globalAlpha=1
 ctx.globalCompositeOperation='source-over'
}
new ResizeObserver(()=>{
 const scale=Math.min(devicePixelRatio,1.35,820/Math.max(1,canvas.clientWidth,canvas.clientHeight))
 const w=Math.round(canvas.clientWidth*scale),h=Math.round(canvas.clientHeight*scale)
 if(canvas.width===w&&canvas.height===h)return
 canvas.width=w
 canvas.height=h
 draw()
}).observe(canvas)
new IntersectionObserver(([entry])=>{
 visible=entry.isIntersecting
 if(visible)requestFrame()
}).observe(canvas)
let last=0,heroDirty=false
// On the 2D fallback, keep the hero transform smooth during continuous scrolling.
let scheduled=false,scrolling=false,scrollTimer
function trackScroll(){
 scrolling=true
 clearTimeout(scrollTimer)
 scrollTimer=setTimeout(()=>{scrolling=false;requestFrame()},95)
 queueScroll()
}
function requestFrame(){
 if(scheduled||document.hidden)return
 scheduled=true
 requestAnimationFrame(animate)
}
function queueScroll(){scrollDirty=true;requestFrame()}
document.addEventListener('visibilitychange',queueScroll)
function animate(now){
 scheduled=false
 if(scrollDirty)updateScroll()
 if(visible&&(heroDirty||((!scrolling||ribbonGL)&&!paused&&now-last>=15))){
  heroDirty=false
  if(!paused)t+=Math.min(50,now-last)/1000
  heroPointer.x+=(cursor.x-heroPointer.x)*.14
  heroPointer.y+=(cursor.y-heroPointer.y)*.14
  draw()
  last=now}
 for(const scene of scenes)scene.render(now)
 if(!paused&&(((!scrolling||ribbonGL)&&visible)||scenes.some(scene=>scene.moving())))requestFrame()
}
requestFrame()


const clamp=n=>Math.min(1,Math.max(0,n))
const tau=2*PI


// Work in an 800-unit square so the illustrations scale with the text.
function stroke(c,points,color,width=1){
 c.beginPath()
 for(const [x,y] of points)c.lineTo(x,y)
 c.lineWidth=width
 c.strokeStyle=color
 c.stroke()
}
function dot(c,x,y,r,color){
 c.fillStyle=color
 c.beginPath()
 c.arc(x,y,r,0,tau)
 c.fill()
}
function glow(c,x,y,r,color){
 const g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,color)
 g.addColorStop(1,color.slice(0,7)+'00')
 dot(c,x,y,r,g)
}
function caption(c,x,y,label,color){
 c.fillStyle=color
 c.font='500 15px monospace'
 c.textAlign='center'
 c.fillText(label,x,y)
}
function ring(c,x,y,r,color,width){
 c.beginPath()
 c.arc(x,y,r,0,tau)
 c.lineWidth=width
 c.strokeStyle=color
 c.stroke()
}
function randomSource(){
 let seed=39
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function field(x,y,z=0){
 const X=x*.92-y*.39,Y=y*.92+x*.39
 const depth=1/(1+Y*.00055)
 return [400+X*depth,388-Y*.62*depth-z]
}
function stadium(c){
 const random=randomSource()
 glow(c,398,370,355,cool+'28')
 // The crowd follows concentric tiers around the pitch.
 for(let n=0;n<14500;n++){
  const a=random()*tau,floor=Math.floor(random()*43)
  const x=Math.sign(cos(a))*Math.abs(cos(a))**.55
  const y=Math.sign(sin(a))*Math.abs(sin(a))**.55
  const [px,py]=field(x*(280+floor*3),y*(192+floor*2.8),floor*1.45)
  c.globalAlpha=(1-floor/48)*random()*.78
  c.fillStyle=n%7===0?hot:cool
  c.fillRect(px,py,1.6,1.6)
 }
 c.globalAlpha=1
 for(let j=-24;j<24;j++){
  const x=j*10
  stroke(c,[field(x,-154),field(x,154)],cool+(j%2?'12':'20'),10)
 }
 const box=(x,y,w,h)=>stroke(c,[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(a=>field(...a)),cool+'d0',1.55)
 box(-240,-154,480,308)
 stroke(c,[field(0,-154),field(0,154)],cool+'c0',1.6)
 stroke(c,Array.from({length:81},(_,i)=>field(42*cos(i*tau/80),42*sin(i*tau/80))),cool+'cc',1.6)
 for(const end of [-1,1]){
  box(240*end,-85,-72*end,170)
  box(240*end,-40,-24*end,80)
  box(240*end,-18,10*end,36)
  for(const side of [-1,1]){
   const [x,y]=field(end*273,side*185)
   stroke(c,[[x,y],[x,y-90]],'#ffffff50',2)
   glow(c,x,y-90,72,cool+'70')
   stroke(c,[[x-20,y-90],[x+20,y-96]],'#ffffff',4)
  }
 }
 // The broadcast frame surrounds the entire pitch. The players are part of
 // the illustration, never a target for an analysis label or a tracking path.
 for(const x of [56,744]){
  for(const y of [110,606]){
   stroke(c,[[x+(x<400?34:-34),y],[x,y],[x,y+(y<300?28:-28)]],'#ffffff77',2)
  }
 }
 c.fillStyle='#faf8f4'
 c.font='500 21px monospace'
 c.textAlign='left'
 c.fillText('LIVE   /   SRT',96,80)
 c.fillStyle=hot
 c.fillRect(310,62,6,20)
 c.fillStyle=cool
 c.fillRect(479,62,6,20)
 c.textAlign='center'
 c.fillStyle='white'
 c.fillText('1    :    1',398,80)
}
const formation=[[-224,0],[-135,-90],[-124,-12],[-144,80],[-85,39],[-40,-40],[-28,-128],[44,104],[136,50],[99,-66],[151,-100]]
function broadcast(c,time,mode){
 // Both sides move with the game. No telemetry is attached to a player.
 for(const side of [1,-1]){
  const color=side===1?hot:cool
  formation.forEach(([x,y],i)=>{
   const shift=i===0?0:14*sin(time*.6+i*.64)+8*sin(time*1.2+side)
   const pos=field(x*side+shift,y*side+side*8+10*cos(time*.9+i))
   dot(c,...pos,11,color+'24')
   dot(c,...pos,5.7,color)
   dot(c,...pos,1.6,'#ffffffbf')
  })
 }
 const seconds=43*60+12+Math.floor(time)%2700
 c.font='500 21px monospace'
 c.textAlign='right'
 c.fillStyle='white'
 c.fillText(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'),744,80)
 dot(c,72,72,7,hot)
 glow(c,72,72,22+sin(time*3)*6,hot+'70')
 c.font='500 18px monospace'
 c.textAlign='left'
 c.fillStyle=cool
 c.fillText('AUDIO',56,677)
 for(let i=0;i<112;i++){
  const phase=i+time*14
  const h=3+22*(.5+.5*sin(phase*1.74))*(1+.75*sin(phase*.32)+.23*cos(phase*.58))*sin(PI*i/112)
  c.fillStyle=mode===1?cool:cool+'ba'
  c.fillRect(146+i*5.3,670-h,2.5,2*h)
 }
}
function routePoint(t){
 return [125+550*t+55*sin(t*PI*4),605-432*t+32*sin(t*PI*5)]
}
function terrain(c){
 // Project a ridgeline mesh, leaving a valley along the sample route.
 const height=(x,y)=>{
  const distance=Math.abs(x+1.27*y-893)
  const ridge=sin(x*.019+y*.013)+.43*cos(x*.042-y*.031)+.25*sin(.084*x+.05*y)
  return (90+ridge*55)*clamp((distance-58)/160)*sin(PI*x/800)*sin(PI*y/800)
 }
 glow(c,415,400,370,cool+'20')
 // Draw front to back and skip the segments hidden by nearer ridges.
 const horizon=new Float32Array(161).fill(Infinity)
 for(let row=129;row>=0;row--){
  const v=row/130
  let connected=false
  c.beginPath()
  for(let col=0;col<=160;col++){
   const x=col*5,y=110+v*605+36*sin(x*.009+row*.03)
   const projected=y-height(x,y)
   if(projected>=horizon[col]){connected=false;continue}
   horizon[col]=projected
   if(connected)c.lineTo(x,projected)
   else c.moveTo(x,projected)
   connected=true
  }
  c.lineWidth=row%6?.95:1.8
  c.strokeStyle=cool+(row%6?'5a':'a4')
  c.stroke()
 }
 c.globalCompositeOperation='destination-in'
 const mask=c.createRadialGradient(400,390,200,400,390,395)
 mask.addColorStop(0,'#fff');mask.addColorStop(1,'#fff0')
 c.fillStyle=mask
 c.fillRect(0,0,800,800)
 c.globalCompositeOperation='source-over'
 const route=Array.from({length:201},(_,i)=>routePoint(i/200))
 stroke(c,route,hot+'14',21)
 stroke(c,route,hot+'30',11)
 stroke(c,route,hot,5)
 stroke(c,route,'#ffffff99',1.2)
}
function journey(c,time,mode){
 for(let j=0;j<3;j++){
  const [x,y]=routePoint(j/2),active=j===mode,color=active?hot:cool
  glow(c,x,y,active?76:32,color+'70')
  dot(c,x,y,10,'#0b1013')
  ring(c,x,y,9,color,3)
  dot(c,x,y,4,'white')
  if(active){
   ring(c,x,y,24+sin(time*3)*5,color+'a0',1.6)
   stroke(c,[[x,y-15],[x,j===2?y-49:y-78]],color,2)
   caption(c,x,j===2?y-64:y-93,['01  PROFILE','02  ROUTE','03  PICKUP'][j],color)
  }
 }
 const p=(time*.09+.22)%1
 stroke(c,Array.from({length:25},(_,i)=>routePoint(Math.max(0,p-i*.002))),'white',3)
 const pos=routePoint(p)
 glow(c,...pos,24,'#ffffffdd')
 dot(c,...pos,6,'white')
}

function results(c,time,mode){
 const wins=mode?6691:6367, timeout=mode?59:43
 glow(c,400,400,355,cool+'18')
 // Batch each ring by outcome, preserving one dot per test game.
 for(let row=0;row<25;row++){
  const r=185+row*5
  c.globalAlpha=.54+.45*row/24
  let color
  for(let sector=0;sector<400;sector++){
   const i=sector*25+row
   const next=i<wins?cool:i<10000-timeout?hot:'#fff'
   if(next!==color){
    if(color)c.fill()
    c.beginPath()
    c.fillStyle=color=next
   }
   const a=sector*tau/400-PI/2,x=400+r*cos(a),y=400+r*sin(a)
   c.moveTo(x+1.33,y)
   c.arc(x,y,1.33,0,tau)
  }
  c.fill()
 }
 c.globalAlpha=1
 ring(c,400,400,319,'#ffffff40',1)
 for(let i=0;i<100;i++){
  const a=i*tau/100-PI/2
  const point=r=>[400+r*cos(a),400+r*sin(a)]
  stroke(c,[point(328),point(i%5?333:342)],i%5?'#ffffff55':'#ffffff',1.5)
 }
 const a=wins/10000*tau-PI/2
 const x=400+319*cos(a),y=400+319*sin(a)
 glow(c,x,y,42,cool+'cc')
 dot(c,x,y,7,'white')

}

function chapter(article,paint,overlay){
 const stage=article.querySelector('.scene')
 const art=article.querySelector('.art')
 const screen=art.querySelector('canvas')
 const context=screen.getContext('2d')
 const layer=overlay?document.createElement('canvas'):screen
 const background=layer.getContext('2d')
 const artwork=document.createElement('div')
 artwork.className='artwork'
 screen.before(artwork)
 artwork.append(screen)
 if(overlay){
  layer.setAttribute('aria-hidden','true')
  layer.className='art-background'
  artwork.append(layer)
 }
 const matrix=new DOMMatrix()
 const liveMatrix=new DOMMatrix()
 let sized=false
 const buttons=[...article.querySelectorAll('.choices button')]
 const notes=article.querySelectorAll('.insights p')
 const story=article.querySelector('.story')
 const score=art.querySelector('.score b')
 let manual=false,selected=score?1:0
 let onscreen=false,artVisible=false,dominant=false,dirty=true,refresh=true,previous=0,elapsed=0
 new IntersectionObserver(([entry])=>{
  artVisible=entry.isIntersecting&&entry.intersectionRatio>=.2
  if(artVisible)requestFrame()
 },{threshold:[0,.2]}).observe(art)
 let pointerX=0,pointerY=0
 function invalidate(){dirty=true;requestFrame();queueWarm()}
 function select(index){
  selected=index
  buttons.forEach((button,i)=>{
   button.setAttribute('aria-pressed',index===i)
   notes[i].hidden=i!==index
  })
  if(score){
   score.textContent=index?'66.91%':'63.67%'
   screen.setAttribute('aria-label',index?'6,691 wins, 3,250 captures and 59 timeouts':'6,367 wins, 3,590 captures and 43 timeouts')
  }
  if(score)invalidate()
  refresh=true
  requestFrame()
 }
 select(selected)
 buttons.forEach((button,index)=>button.onclick=()=>{
  manual=true
  if(index===selected)return
  select(index)
  if(!reduced&&!paused){
   artwork.animate([{opacity:.45,scale:'.95'},{opacity:1,scale:'1'}],{duration:460,easing:'ease-out'})
  }
 })
 if(!reduced){
  art.onpointermove=e=>{
   if(e.pointerType==='touch'||paused||score)return
   const box=art.getBoundingClientRect()
   pointerX=(e.clientX-box.left)/box.width-.5
   pointerY=(e.clientY-box.top)/box.height-.5
   artwork.style.rotate='y '+pointerX*16+'deg'
   artwork.style.translate=pointerX*22+'px '+pointerY*18+'px'
  }
  art.onpointerleave=()=>{artwork.style.translate='';artwork.style.rotate=''}
 }
 new ResizeObserver(()=>{
  const ratio=Math.min(devicePixelRatio,1.5,1100/Math.max(1,screen.clientWidth,screen.clientHeight))
  const w=Math.round(screen.clientWidth*ratio),h=Math.round(screen.clientHeight*ratio)
  if(sized&&w===layer.width&&h===layer.height)return
  sized=true
  layer.width=w
  layer.height=h
  if(overlay){
   const liveRatio=Math.min(1,700/Math.max(w,h))
   screen.width=Math.round(w*liveRatio)
   screen.height=Math.round(h*liveRatio)
  }
  const scale=Math.min(w,h)/825
  matrix.a=matrix.d=scale
  matrix.e=w/2-scale*400
  matrix.f=h/2-scale*400
  const liveScale=Math.min(screen.width,screen.height)/825
  liveMatrix.a=liveMatrix.d=liveScale
  liveMatrix.e=screen.width/2-liveScale*400
  liveMatrix.f=screen.height/2-liveScale*400
  background.setTransform(matrix)
  invalidate()
  scrollDirty=true
 }).observe(art)
 function warm(){
  if(!dirty||!sized||!layer.width||!layer.height)return false
  background.clearRect(-2000,-2000,4800,4800)
  paint(background,elapsed,selected)
  refresh=true
  dirty=false
  return true
 }
 function render(now){
  if(!onscreen||!screen.width||!screen.height)return
  if(!dirty&&!refresh&&(!moving()||paused||now-previous<15))return
  if(dirty)warm()
  refresh=false
  if(!overlay)return
  if(!paused)elapsed+=Math.min(now-previous,55)/1000
  previous=now
  context.resetTransform()
  context.clearRect(0,0,screen.width,screen.height)
  context.setTransform(liveMatrix)
  overlay(context,elapsed,selected)
 }
 let pinned=false,stageHeight=0
 new ResizeObserver(()=>{
  pinned=getComputedStyle(stage).position==='sticky'
  stageHeight=stage.offsetHeight
  queueScroll()
 }).observe(stage)
 let lastProgress,lastTransform,lastArtOpacity,lastStoryTransform,lastStoryOpacity
 function scroll(height){
  const box=article.getBoundingClientRect()
  onscreen=box.top<height&&box.bottom>0
  dominant=box.top<height*.5&&box.bottom>height*.5
  if(!onscreen||reduced)return null
  const entry=clamp(box.top/height)
  const exit=pinned?clamp(1-box.bottom/height):0
  const hold=pinned?clamp(-box.top/Math.max(1,box.height-stageHeight)):0
  const progress=pinned?entry:clamp((art.getBoundingClientRect().top/height-.62)*2.5)
  return {pinned,entry,exit,hold,progress}
 }
 function applyScroll(state){
  if(!state)return
  const {pinned,entry,exit,hold,progress}=state
  // A click keeps the chosen step in place, even when the reader scrolls back.
  if(pinned&&!manual&&!score&&!paused){
   const step=hold<.30?0:hold<.68?1:2
   if(step!==selected)select(step)
  }
  const stageProgress=pinned?(.15*(1-entry)+.7*hold+.15*exit):0
  if(stageProgress!==lastProgress){
   stage.style.setProperty('--progress',stageProgress)
   lastProgress=stageProgress
  }
  const scale=1-progress*.32+hold*(score ? .025 : .055)+exit*.12
  const transform='translateY('+(progress*10-exit*15)+'%) scale('+scale+')'
  const screenTransform=transform+' rotate('+((score?-45:12)*progress-exit*12)+'deg)'
  if(screenTransform!==lastTransform){
   artwork.style.transform=screenTransform
   if(score)score.parentElement.style.transform=transform
   lastTransform=screenTransform
  }
  const opacity=clamp(1.7-progress*1.8-exit)
  if(opacity!==lastArtOpacity){art.style.opacity=opacity;lastArtOpacity=opacity}
  const storyTransform=pinned?'translateY('+(entry*90-exit*80)+'px)':''
  const storyOpacity=pinned?clamp(1.45-entry*1.75-exit*1.8):''
  if(storyTransform!==lastStoryTransform){story.style.transform=storyTransform;lastStoryTransform=storyTransform}
  if(storyOpacity!==lastStoryOpacity){story.style.opacity=storyOpacity;lastStoryOpacity=storyOpacity}
 }
 function moving(){
  return onscreen&&artVisible&&overlay&&(!scrolling||(dominant&&(lastArtOpacity===undefined||lastArtOpacity>.5)))
 }
 return {scroll,applyScroll,render,invalidate,warm,moving}
}
let warming=false
function queueWarm(){
 if(warming)return
 warming=true
 requestAnimationFrame(()=>{
  const idle=callback=>window.requestIdleCallback?window.requestIdleCallback(callback):setTimeout(callback,32)
  idle(()=>{
   warming=false
   if(document.hidden)return
   if(scrolling){setTimeout(queueWarm,120);return}
   // Each idle turn paints at most one background, in chapter order.
   if(scenes.some(scene=>scene.warm()))queueWarm()
  })
 })
}
document.addEventListener('visibilitychange',queueWarm)
let scrollDirty=true
const scenes=[
 chapter(document.querySelector('#storyline'),stadium,broadcast),
 chapter(document.querySelector('#trip'),terrain,journey),
 chapter(document.querySelector('#agents'),results)
]
const aboutSection=document.querySelector('#about')
let lastAboutMovement
function updateAbout(bounds,height){
 if(!aboutSection)return
 if(bounds&&(bounds.top>height||bounds.bottom<0))return
 const movement=reduced||paused?0:clamp((height-bounds.top)/(height+bounds.height))*2-1
 const value=(movement*8).toFixed(2)+'px'
 if(value!==lastAboutMovement){
  aboutSection.style.setProperty('--about-photo-y',value)
  lastAboutMovement=value
 }
}

const work=document.querySelector('#work')
const intro=work.querySelector('h2')
const meter=document.querySelector('.page-meter')
const signature=document.querySelector('.signature')
const copy=document.querySelector('.copy')
// Cache the footer threads so scrolling only moves a bitmap.
const signatureCanvas=document.createElement('canvas')
signatureCanvas.setAttribute('aria-hidden','true')
const signatureLayer=document.createElement('div')
signatureLayer.className='signature-threads'
signatureLayer.append(signatureCanvas)
signature.replaceChildren(signatureLayer)
const signatureContext=signatureCanvas.getContext('2d')
const signaturePaths=Array.from({length:60},(_,n)=>{
 const v=n/59
 return {path:new Path2D('M-60 320 C 370 '+(850-v*420)+' 600 '+(810-v*680)+' 940 '+(420-v*106)+' S 1260 '+(10+v*660)+' 1490 '+(-110+v*365)),accent:n%11===0,alpha:.18+.4*v}
})
let signatureCacheKey=''
function cacheSignature(){
 const width=signature.clientWidth,height=signature.clientHeight
 if(!width||!height)return
 const style=getComputedStyle(root)
 const accent=style.getPropertyValue('--accent').trim(),red=style.getPropertyValue('--red').trim()
 const mobile=matchMedia('(max-width:800px)').matches
 const scale=Math.min(devicePixelRatio||1,1.35,1800/Math.max(width,height*1.22))
 const key=[width,height,scale,accent,red,mobile].join('|')
 if(key===signatureCacheKey)return
 signatureCacheKey=key
 signatureCanvas.width=Math.max(1,Math.round(width*scale))
 signatureCanvas.height=Math.max(1,Math.round(height*1.22*scale))
 signatureContext.setTransform(signatureCanvas.width/1400,0,0,signatureCanvas.height/732,0,signatureCanvas.height*132/732)
 for(const thread of signaturePaths){
  signatureContext.strokeStyle=thread.accent?accent:red
  signatureContext.globalAlpha=thread.alpha
  signatureContext.stroke(thread.path)
 }
 if(!mobile){
  signatureContext.setTransform(1,0,0,1,0,0)
  signatureContext.globalAlpha=1
  signatureContext.globalCompositeOperation='destination-in'
  const fade=signatureContext.createLinearGradient(0,0,signatureCanvas.width,0)
  fade.addColorStop(.15,'rgba(0,0,0,0)')
  fade.addColorStop(.4,'rgba(0,0,0,.06667)')
  fade.addColorStop(.78,'rgba(0,0,0,1)')
  signatureContext.fillStyle=fade
  signatureContext.fillRect(0,0,signatureCanvas.width,signatureCanvas.height)
 }
}
cacheSignature()
new ResizeObserver(cacheSignature).observe(signature)
new MutationObserver(cacheSignature).observe(root,{attributes:true,attributeFilter:['class','data-palette']})
addEventListener('resize',cacheSignature,{passive:true})
let lastWorkVisible,lastMeter,lastReveal,lastHeroProgress,lastSignatureProgress
function updateScroll(){
 scrollDirty=false
 const height=innerHeight,y=scrollY
 // Read geometry for every section before applying any scroll-driven styles.
 const sceneStates=scenes.map(scene=>scene.scroll(height))
 const aboutBounds=aboutSection&&!reduced&&!paused?aboutSection.getBoundingClientRect():null
 const bounds=work.getBoundingClientRect()
 const workVisible=bounds.top<20&&bounds.bottom>height*.4
 const meterProgress=clamp(y/Math.max(1,root.scrollHeight-height))
 const reveal=reduced?0:clamp((bounds.top/height-.33)*1.8)
 const progress=reduced?0:clamp(y/hero.offsetHeight)
 const foot=reduced?null:signature.getBoundingClientRect()
 scenes.forEach((scene,index)=>scene.applyScroll(sceneStates[index]))
 updateAbout(aboutBounds,height)
 if(workVisible!==lastWorkVisible){work.classList.toggle('in-view',workVisible);lastWorkVisible=workVisible}
 if(meterProgress!==lastMeter){meter.style.transform='scaleX('+meterProgress+')';lastMeter=meterProgress}
 if(reduced)return
 if(reveal!==lastReveal){
  // Moving the title and its clipped container in opposite directions keeps
  // the original wipe, with no new clip path to rasterize as the page scrolls.
  intro.style.transform='translateY(calc('+reveal*46+'px - '+reveal*100+'%))'
  intro.firstElementChild.style.transform='translateY('+reveal*100+'%)'
  lastReveal=reveal
 }
 heroProgress=progress
 if(progress!==lastHeroProgress){
  copy.style.transform='translateY('+progress*52+'px)'
  copy.style.opacity=clamp(1.28-progress*1.68)
  canvas.style.transform='translateY('+progress*14+'%)'
  lastHeroProgress=progress
 }
 if(foot.top<height){
  const signatureProgress=clamp(foot.top/height)
  if(signatureProgress!==lastSignatureProgress){
   signature.firstChild.style.transform='translateY('+signatureProgress*22+'%)'
   lastSignatureProgress=signatureProgress
  }
 }
}
addEventListener('scroll',trackScroll,{passive:true})
for(const event of ['resize','pageshow'])addEventListener(event,queueScroll,{passive:true})
new ResizeObserver(queueScroll).observe(document.body)

const rates=[[65.05,67.55],[61.70,66.70],[62.70,66.30],[66.90,67.55],[62,66.45]]
const rows=document.querySelector('.plot-rows')
const output=document.createElement('output')
rows.nextElementSibling.after(output)
rates.forEach(([before,after],index)=>{
 const button=document.createElement('button')
 const summary='Run '+(index+1)+' improved by '+Math.round((after-before)*20)+' wins.'
 button.className='plot-row'
 button.innerHTML='Run '+(index+1)+'<span class="track"><b></b></span>'
 button.style.setProperty('--start',(before-60)*10+'%')
 button.style.setProperty('--end',(after-60)*10+'%')
 button.style.setProperty('--delay',index*.075+'s')
 button.setAttribute('aria-label',summary+' '+before+'% to '+after+'%')
 button.onclick=()=>{
  for(const row of rows.children)row.setAttribute('aria-pressed',row===button)
  output.textContent=summary+' '+before.toFixed(2)+'% to '+after.toFixed(2)+'%'
 }
 rows.append(button)
})
rows.children[1].click()

const zone=new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
function updateClock(){document.querySelector('#golden').textContent=zone.format(new Date())}
updateClock()
setInterval(updateClock,15000)
let statusTimer
document.querySelector('#copy-mail').onclick=async()=>{
 const status=document.querySelector('.email output')
 const address=document.querySelector('.email a').getAttribute('href').slice(7)
 try{await navigator.clipboard.writeText(address);status.textContent='Copied'}
 catch{status.textContent='Select the address to copy it.'}
 clearTimeout(statusTimer)
 statusTimer=setTimeout(()=>status.textContent='',2500)
}
if(!reduced){
 const enter=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting)continue
   if(!paused){
    target.classList.add('show')
    target.animate([{opacity:0,transform:'translateY(40px)'},{opacity:1,transform:'none'}],{duration:540,easing:'cubic-bezier(.19,1,.22,1)'})
   }
   enter.unobserve(target)
  }
 },{rootMargin:'0px 0px -4% 0px'})
 document.querySelectorAll('.about-photo,.about-copy,.story li,.next-up a,.paper>div,#contact h2,.email').forEach(el=>enter.observe(el))
}

;(() => {
 const section = document.querySelector('#resume.career');
 if (!section) return;
 const timeline = section.querySelector('.career-timeline');
 const wave=section.querySelector('.career-wave')
 const drawing=wave.querySelector('svg')
 const cover=wave.querySelector('.wave-cover')
 const lines=Array.from({length:32},(_,i)=>{
  const path=document.createElementNS('http://www.w3.org/2000/svg','path')
  path.setAttribute('stroke','url(#thread)')
  path.setAttribute('stroke-opacity',.24+i/60)
  drawing.append(path)
  return path
 })
 // Rasterize the curves once and slide a single cover away on entry.
 let drawnIndex=-1
 function trace(index,animate=true){
  if(index!==drawnIndex){
   drawnIndex=index
   const height=55+index*5
   const mid=176+index*18
   lines.forEach((path,i)=>{
    const v=i/31
    path.setAttribute('d','M0 70 C90 70 110 '+(70-height+90*v)+' '+mid+' 70 S345 '+(70+height-126*v)+' 410 70 Q450 '+(48+48*v)+' 500 70')
   })
  }
  cover.getAnimations().forEach(animation=>animation.cancel())
  if(animate&&!paused&&!reduced){
   cover.animate([{transform:'translateX(-14%)'},{transform:'translateX(100%)'}],{duration:1100,easing:'cubic-bezier(.22,.74,.2,1)'})
  }
 }
 const entries = [...timeline.querySelectorAll('[data-career]')];
 const panels = [...section.querySelectorAll('.career-panel')];
 const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
 let active = null;
 timeline.setAttribute('role', 'tablist');
 timeline.setAttribute('aria-orientation', innerWidth < 780 ? 'horizontal' : 'vertical');
 entries.forEach(entry => {
  entry.setAttribute('role', 'tab');
  entry.setAttribute('aria-controls', entry.dataset.career);
 });
 panels.forEach(panel => {
  panel.setAttribute('role', 'tabpanel');
  panel.tabIndex = 0;
 });
 function select(id, animate = true) {
  const selected = entries.find(entry => entry.dataset.career === id);
  if (!selected) return false;
  if(active===id)return true;
  timeline.style.setProperty('--trail', selected.offsetTop+'px');
  active = id;
  trace(entries.indexOf(selected),animate)
  entries.forEach(entry => {
   const isSelected = entry === selected;
   entry.setAttribute('aria-selected', String(isSelected));
   entry.tabIndex = isSelected ? 0 : -1;
  });
  const restoreTop = animate && timeline.getBoundingClientRect().top - section.querySelector('.career-layout').getBoundingClientRect().top > 60;
  panels.forEach(panel => { panel.hidden = panel.id !== id; });
  if (restoreTop && animate) section.querySelector('.career-layout').scrollIntoView({block:'start',behavior:reduced||paused?'instant':'smooth'});
  const panel = document.getElementById(id);
  if (animate && !paused && !prefersReducedMotion.matches) {
   panel.getAnimations().forEach(animation => animation.cancel());
   panel.animate([{ opacity: .15, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  return true;
 }
 function updateHash(id) {
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
 }
 entries.forEach((entry, index) => {
  entry.addEventListener('click', event => {
   if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
   event.preventDefault();
   select(entry.dataset.career);
   if(innerWidth<780)entry.scrollIntoView({block:'nearest',inline:'nearest'});
   updateHash(entry.dataset.career);
  });
  entry.addEventListener('keydown', event => {
   let next = index;
   if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % entries.length;
   else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + entries.length) % entries.length;
   else if (event.key === 'Home') next = 0;
   else if (event.key === 'End') next = entries.length - 1;
   else return;
   event.preventDefault();
   const target = entries[next];
   select(target.dataset.career);
   updateHash(target.dataset.career);
   target.focus({ preventScroll: true });
   if (innerWidth < 780) target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  });
 });
 // Let native links create history entries and move keyboard focus. Only
 // animate nearby destinations so résumé links don't scroll through every project.
 document.addEventListener('click', event => {
  const link=event.target.closest('a[href^="#"]')
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
  const id=link.hash.slice(1)
  const destination=document.getElementById(id)
  if(!destination)return
  if(!section.contains(link))select(id,false)
  const nearby=Math.abs(destination.getBoundingClientRect().top)<innerHeight*1.25
  root.classList.toggle('nearby',nearby&&!paused&&!reduced)
 })
 function syncHash() { select(location.hash.slice(1)); }
 addEventListener('hashchange', syncHash);
 addEventListener('resize', () => timeline.setAttribute('aria-orientation', innerWidth < 780 ? 'horizontal' : 'vertical'), { passive: true });
 const arrival=new IntersectionObserver(([entry])=>{
  if(entry.isIntersecting){trace(entries.findIndex(e=>e.dataset.career===active));arrival.disconnect()}
 })
 arrival.observe(wave)
 new ResizeObserver(()=>{
  const current=entries.find(e=>e.dataset.career===active)
  if(current)timeline.style.setProperty('--trail',current.offsetTop+'px')
 }).observe(timeline)
 section.classList.add('career-enhanced');
 select(entries.some(entry => '#' + entry.dataset.career === location.hash) ? location.hash.slice(1) : 'owl', false);
 if (panels.some(panel => '#' + panel.id === location.hash)) {
  requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant', block: 'start' }));
 }
})();
