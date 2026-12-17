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

test("browser route refresh signals are account-scoped and do not store preferences",()=>{
  const stored=new Map();
  const editor=load("alpha",stored);
  editor.notify("1");
  editor.notify("invalid");
  assert.deepEqual([...stored.keys()],[editor.storageKey("1")]);
  assert.notEqual(editor.storageKey("1"),editor.storageKey("2"));
  assert.notEqual(editor.color("42",["42","43"]),editor.color("43",["42","43"]));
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
