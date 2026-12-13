"use strict";
(() => {
  if(window.APP_CONFIG?.ENVIRONMENT!=="alpha")return;
  const numericId=value=>/^[1-9]\d{0,17}$/.test(String(value))?String(value):null;
  const storageKey=userId=>numericId(userId)?`stepby.alpha.route-display.v1.${userId}`:null;
  function get(userId) {
    try {
      const key=storageKey(userId);
      const stored=key&&JSON.parse(window.localStorage.getItem(key));
      return Array.isArray(stored)?[...new Set(stored.map(numericId).filter(Boolean))]:[];
    } catch {return [];}
  }
  function set(userId,routeId,enabled) {
    const key=storageKey(userId),id=numericId(routeId);
    if(!key||!id)return false;
    const ids=new Set(get(userId));
    if(enabled)ids.add(id);
    else ids.delete(id);
    try {
      window.localStorage.setItem(key,JSON.stringify([...ids]));
      return true;
    } catch {return false;}
  }
  const palette=["#b92754","#6846ba","#b45c13","#a12e9c","#08766c","#9a382f","#4d55a7","#786619"];
  function color(routeId,checkedIds=[]) {
    const index=checkedIds.indexOf(String(routeId));
    return index<0?palette[0]:index<palette.length?palette[index]:`hsl(${Math.round(index*137.508)%360} 70% 38%)`;
  }
  // CSS ピクセルで測る。別区間の端点同士を結んで判定しない。
  function distanceToRecord(tap,geometry,project) {
    const isCoordinate=value=>Array.isArray(value)
      ? typeof value[0]==="number"&&typeof value[1]==="number"
      : Boolean(value&&Number.isFinite(value.lat)&&Number.isFinite(value.lng));
    const measured=point=>Math.hypot(tap.x-point.x,tap.y-point.y);
    const toPoint=value=>{
      if(!isCoordinate(value))return null;
      const point=project(value);
      return point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?point:null;
    };
    function distance(value) {
      if(isCoordinate(value)){const point=toPoint(value);return point?measured(point):Infinity;}
      if(!Array.isArray(value))return Infinity;
      let min=Infinity,previous=null;
      for(const part of value) {
        const next=toPoint(part);
        if(!next){
          previous=null;
          if(Array.isArray(part)&&!isCoordinate(part))min=Math.min(min,distance(part));
          continue;
        }
        min=Math.min(min,measured(next));
        if(previous){
          const dx=next.x-previous.x,dy=next.y-previous.y,length=dx*dx+dy*dy;
          if(length){
            const ratio=Math.max(0,Math.min(1,((tap.x-previous.x)*dx+(tap.y-previous.y)*dy)/length));
            min=Math.min(min,measured({x:previous.x+ratio*dx,y:previous.y+ratio*dy}));
          }
        }
        previous=next;
      }
      return min;
    }
    return distance(geometry);
  }
  window.StepByRouteDisplay={get,set,color,storageKey,distanceToRecord};
})();
