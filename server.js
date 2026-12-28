const http=require('http'),fs=require('fs'),path=require('path');
const PIN=process.env.ADMIN_PIN, PORT=process.env.PORT||3000, DB=require('path').join(process.env.DATA_DIR||__dirname,'data.json');
if(!PIN){console.log('Set ADMIN_PIN first, e.g. ADMIN_PIN=yourSecret node server.js');process.exit(1)}
const rooms=[['Standard room',150000],['Deluxe room',250000],['Family suite',400000]].map(([name,price],i)=>({id:i+1,name,price}));
let db={seq:100,foods:[{id:1,name:'Chicken and chips',price:25000},{id:2,name:'Beef burger',price:30000},{id:3,name:'Chicken rolex',price:8000}],orders:[]};
if(fs.existsSync(DB))db=JSON.parse(fs.readFileSync(DB));
db.rooms=db.rooms||rooms;
const save=()=>fs.writeFileSync(DB,JSON.stringify(db));
const send=(res,code,data,type='application/json')=>{res.writeHead(code,{'Content-Type':type});res.end(type==='application/json'?JSON.stringify(data):data)};
const text=(v,n=60)=>String(v||'').trim().slice(0,n);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/manifest+json','.png':'image/png','.css':'text/css'};
let fails=0,lock=0;
const dirs=[__dirname,path.join(__dirname,'public')].filter(d=>fs.existsSync(d));
// accepts index.html, Index.html or index (1).html
function find(name){const ext=path.extname(name),base=name.slice(0,-ext.length);
 const re=new RegExp('^'+base+'( ?\\((\\d+)\\))?\\'+ext+'$','i');
 for(const d of dirs){const all=fs.readdirSync(d);if(all.includes(name))return path.join(d,name);
  const hit=all.filter(x=>re.test(x)).sort().pop();if(hit)return path.join(d,hit)}
 return ''}
const listing=()=>dirs.flatMap(d=>fs.readdirSync(d).filter(x=>/\.(html|css|png)/i.test(x)).map(x=>path.relative(__dirname,path.join(d,x)))).join(', ')||'none';
http.createServer((req,res)=>{
 const url=req.url.split('?')[0];let body='';
 req.on('data',c=>{body+=c;if(body.length>600000)req.destroy()});
 req.on('end',()=>{try{
  if(!url.startsWith('/api/')){
   const name=url==='/'?'index.html':url==='/admin'?'admin.html':url.slice(1);
   const ok=['index.html','admin.html','style.css','manifest.json','manifest-admin.json','icon-192.png','icon-512.png','admin-192.png','admin-512.png'].includes(name);
   const f=ok?find(name):'';
   if(f)return send(res,200,fs.readFileSync(f),types[path.extname(name)]);
   return send(res,404,'Missing file: '+(ok?name:'unknown')+'. Files on server: '+listing(),'text/plain');
  }
  const d=body?JSON.parse(body):{}, m=req.method, admin=req.headers['x-pin']===PIN, id=+url.split('/')[3];
  if(m==='GET'&&url==='/api/menu')return send(res,200,{foods:db.foods,rooms:db.rooms});
  if(m==='POST'&&url==='/api/orders'){
   const list=d.type==='room'?db.rooms:db.foods;
   const items=(d.items||[]).map(i=>{const x=list.find(y=>y.id===i.id),q=Math.min(30,Math.max(1,parseInt(i.qty)||1));return x&&{name:x.name,price:x.price,qty:q}}).filter(Boolean);
   const name=text(d.name),phone=text(d.phone,20),place=text(d.place);
   if(!items.length||!name||!phone||!place)return send(res,400,{error:'Fill in all details'});
   const o={id:++db.seq,type:d.type==='room'?'Room booking':'Food',items,name,phone,place,status:0,total:items.reduce((s,i)=>s+i.price*i.qty,0)};
   db.orders.unshift(o);save();return send(res,200,{id:o.id,total:o.total});
  }
  if(m==='GET'&&url.startsWith('/api/status/'))return send(res,200,{status:db.orders.find(o=>o.id===id)?.status??null,type:db.orders.find(o=>o.id===id)?.type});
  if(Date.now()<lock)return send(res,429,{error:'Too many wrong PINs. Wait 15 minutes'});
  if(!admin){if(++fails>=10){lock=Date.now()+900000;fails=0}return send(res,401,{error:'Wrong PIN'})}
  fails=0;
  if(m==='GET'&&url==='/api/orders')return send(res,200,db.orders);
  if(m==='POST'&&url.startsWith('/api/orders/')){const o=db.orders.find(o=>o.id===id);if(o&&o.status<3)o.status=url.endsWith('/cancel')?4:o.status+1}
  else if(m==='POST'&&url==='/api/foods'){
   const name=text(d.name),price=parseInt(d.price),photo=/^data:image\/jpeg;base64,[\w+/=]+$/.test(d.photo)?d.photo:'';
   if(!name||!(price>0))return send(res,400,{error:'Enter a name and price'});
   db.foods.push({id:Date.now(),name,price,photo});
  } else if(m==='POST'&&url.split('?')[0].startsWith('/api/rooms')){
   const photo=/^data:image\/jpeg;base64,[\w+/=]+$/.test(d.photo)?d.photo:'', price=parseInt(d.price), name=text(d.name);
   const x=db.rooms.find(r=>r.id===id);
   if(x){if(photo)x.photo=photo;if(price>0)x.price=price}
   else if(url==='/api/rooms'&&name&&price>0)db.rooms.push({id:Date.now(),name,price,photo});
   else return send(res,400,{error:'Enter a room name and price'});
  } else if(m==='DELETE'&&url.startsWith('/api/rooms/'))db.rooms=db.rooms.filter(r=>r.id!==id);
  else if(m==='DELETE'&&url.startsWith('/api/foods/'))db.foods=db.foods.filter(f=>f.id!==id);
  else return send(res,404,{});
  save();send(res,200,{ok:true});
 }catch(e){send(res,400,{error:'Bad request'})}});
}).listen(PORT,()=>console.log('Open http://localhost:'+PORT+' and /admin'));
