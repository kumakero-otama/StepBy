"use strict";
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const test=require("node:test");
const read=file=>readFileSync(join(__dirname,"../UI0",file),"utf8");

test("switch surfaces load one shared design while the map cards retain their original display",()=>{
  for(const suffix of ["","_en","_hi"]){
    for(const page of ["setting/Index","map/Index","post_road/Index","profile/edit","road_info_detail/Index"]){
      assert.match(read(page+suffix+".html"),/href="\.\.\/stepby-switch\.css\?/);
    }
    const map=read("map/Index"+suffix+".html");
    assert.equal([...map.matchAll(/class="record-toggle-status"/g)].length,2);
    assert.doesNotMatch(map,/class="stepby-card-switch"/);
  }
  assert.match(read("route/Index.html"),/href="\.\.\/stepby-switch\.css\?/);
  assert.doesNotMatch(read("setting/ui4-layout.css"),/#alpha-publication-panel \.switch/);
  const css=read("stepby-switch.css");
  assert.match(css,/--stepby-switch-off:#dfe5ea/);
  assert.match(css,/--stepby-switch-on:#b9f5c5/);
  assert.match(css,/--stepby-switch-thumb:#4b5963/);
});
