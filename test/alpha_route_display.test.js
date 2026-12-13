"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {runInNewContext}=require("node:vm");
const {join}=require("node:path");
const source=readFileSync(join(__dirname,"../UI0/route-display.js"),"utf8");

function load(environment,store=new Map()){
  const window={APP_CONFIG:{ENVIRONMENT:environment},localStorage:{
    getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)
  }};
  runInNewContext(source,{window});
  return window.StepByRouteDisplay;
}

test("map route choices survive navigation but do not cross accounts or environments",()=>{
  const stored=new Map();
  const editor=load("alpha",stored);
  assert.equal(editor.set("1","42",true),true);
  assert.equal(editor.set("1","43",true),true);
  assert.equal(editor.set("1","42",true),true);
  assert.equal(editor.set("1","invalid",true),false);
  const map=load("alpha",stored);
  assert.deepEqual(Array.from(map.get("1")),["42","43"]);
  assert.deepEqual(Array.from(map.get("2")),[]);
  assert.notEqual(map.color("42",map.get("1")),map.color("43",map.get("1")));
  assert.equal(map.set("1","42",false),true);
  assert.deepEqual(Array.from(editor.get("1")),["43"]);
  assert.equal(load("production",stored),undefined);
});

test("finger distance finds segment middles and points without bridging disconnected paths",()=>{
  const {distanceToRecord}=load("alpha");
  const project=value=>Array.isArray(value)?{x:value[1],y:value[0]}:{x:value.lng,y:value.lat};
  assert.equal(distanceToRecord({x:50,y:20},[[0,0],[0,100]],project),20);
  assert.equal(distanceToRecord({x:5,y:0},{lat:0,lng:0},project),5);
  assert.equal(distanceToRecord({x:50,y:0},[[[0,0],[0,10]],[[0,90],[0,100]]],project),40);
  assert.equal(distanceToRecord({x:4,y:3},[[0,0],[0,0]],project),5);
  assert.equal(distanceToRecord({x:4,y:3},[],project),Infinity);
});
