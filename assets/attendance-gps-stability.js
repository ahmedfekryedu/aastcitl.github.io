/* Kalman-stabilized indoor GPS coordinates with outlier spike rejection */
(function(root){'use strict';
 root.CITLGPSStability={create(){
  let filter=null,previous=null,origin=null,cosLat=1,count=0,residual=0,bestAcc=Infinity,available=false;
  try{
   if(root.kalmanFilter?.KalmanFilter){
    filter=new root.kalmanFilter.KalmanFilter({observation:2,dynamic:'constant-position'});
    available=true;
   }
  }catch(_){}
  return {observe(p){
   const c=p?.coords;
   if(!c||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude))return {available:false,count};
   if(!available||count>=64)return {available:false,count,coords:{latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy}};
   try{
    if(!origin){
     origin=[c.latitude,c.longitude];
     cosLat=Math.max(0.1,Math.cos(origin[0]*Math.PI/180));
    }
    const dx=(((c.longitude-origin[1]+540)%360)-180)*111320*cosLat;
    const dy=(c.latitude-origin[0])*111320;
    // تجاهل القفزات الشاذة من أبراج الشبكة إذا كانت هناك قراءة أدق سابقة
    if(previous&&count>=2&&c.accuracy>Math.max(45,bestAcc*1.6)){
     const jump=Math.hypot(dx-previous.mean[0][0],dy-previous.mean[1][0]);
     if(jump>60)return {available:true,count,state:'variable',coords:null};
    }
    previous=filter.filter({previousCorrected:previous,observation:[dx,dy]});
    count++;
    if(c.accuracy<bestAcc)bestAcc=c.accuracy;
    const fx=previous.mean[0][0],fy=previous.mean[1][0];
    residual=Math.hypot(dx-fx,dy-fy);
    if(!Number.isFinite(residual))throw Error('Invalid stability result');
    const lat=origin[0]+(fy/111320);
    const lng=origin[1]+(fx/(111320*cosLat));
    const smoothedAcc=count>=2?Math.min(c.accuracy,Math.max(12,(bestAcc+c.accuracy)/2)):c.accuracy;
    return {
     available:true,
     count,
     state:count<2?'collecting':residual<=Math.max(8,c.accuracy)?'consistent':'variable',
     coords:{latitude:lat,longitude:lng,accuracy:Math.round(smoothedAcc*10)/10}
    };
   }catch(_){
    available=false;filter=null;previous=null;
    return {available:false,count,coords:{latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy}};
   }
  }};
 }};
})(window);