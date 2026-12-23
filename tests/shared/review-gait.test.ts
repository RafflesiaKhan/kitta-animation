import { expect, it } from 'vitest';
import { steps } from '../../shared/gait';
import { poseRig } from '../../shared/svg-rig-eval';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { SVG_RIG_VIEWS } from '../../shared/svg-rig';
import { encodedFrameMs, frameAt } from '../../shared/timeline';
import type { FrameState, Timeline } from '../../shared/types';

import { restFromPosture } from '../../shared/svg-rig-measure';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioFrame } from '../../shared/StudioFrame';
import { STARTERS } from '../../shared/character/starters';
const pack = fixturePack();

it.each(['profile-left','profile-right'] as const)('faces forward through the entire profile jump in %s', view => {
  for (const progress of [.2,.3,.45,.5,.6,.8]) {
    const frame = {...still, body:{action:'jump' as const,progress,durationMs:1200}};
    for (const flip of [true,false]) {
      const markup = renderToStaticMarkup(createElement(StudioFrame,{
        character:{kind:'svg-rig',id:'review',name:'Haru',packVersion:1,pack,view,framing:'full'},
        frame,width:1600,height:1000,placement:{x:.5,scale:1,bottom:0,flip},background:{kind:'transparent'},
      }));
      const mirror = markup.includes('scale(-1 1)') ? -1 : 1;
      expect(mirror).toBe(flip ? -1 : 1);
      const x = (part:string) => Number(markup.split('data-part="'+part+'" transform="matrix(')[1].split(' ')[4])*mirror;
      for(const side of ['left','right']) {
        const direction = (view === 'profile-left' ? -1 : 1)*(flip ? -1 : 1);
        expect((x('shin-'+side)-x('leg-'+side))*direction).toBeGreaterThanOrEqual(-.001);
      }
    }
  }
});

it('matches measured standing ankles on entry and exit, even with a lean and weight shift', () => {
  const measured = fixturePack();
  measured.views.front.rest = restFromPosture({ headTilt: 0, lean: 6, weightShift: -1 });
  const rig = { framing: 'full' as const, proportions: { legLength: 1.15, torsoWidth: .9 } };
  const rest = poseRig(measured, rig, still);
  for (const facing of ['left', 'right'] as const) {
    for (const progress of [0, 1]) {
      const walking = poseRig(measured, rig, {
        ...still, facing, travel: .68, body: { action: 'walk', progress, durationMs: 2000 },
      });
      for (const id of ['foot-left', 'foot-right']) {
        const ankle = walking.find(p => p.id === id)!.matrix;
        const idle = rest.find(p => p.id === id)!.matrix;
        expect(ankle[4]).toBeCloseTo(idle[4]);
        expect(ankle[5]).toBeCloseTo(idle[5]);
      }
    }
  }
});

const walkLine = (endMs:number, durationMs:number):Timeline => ({
  durationMs, lines:[], cues:[], marks:{expressions:[],actions:[],body:[
    {state:'walk',fromX:.25,toX:.75,startMs:500,endMs}
  ]}
});
it('lands at the target on the final encoded frame',()=>{
  const frame = frameAt(walkLine(1100,1100),encodedFrameMs(1100,1100),0,.25);
  expect(frame.stageX).toBeCloseTo(.75);
  expect(frame.body?.progress ?? 1).toBeCloseTo(1);
});
it.each(['starter','svg'])('keeps actual %s ankles continuous across idle and walking views', kind => {
  const pos = (tick:number) => {
    const frame=frameAt(walkLine(2900,3200),tick*1000/30,0,.25);
    const markup=renderToStaticMarkup(createElement(StudioFrame,{
      character:kind==='starter'?{...STARTERS.kit,framing:'full'}:{kind:'svg-rig',id:'test',name:'Haru',packVersion:1,pack,framing:'full'},
      frame,width:1600,height:1000,placement:{x:.25,scale:1,bottom:0,flip:false},background:{kind:'transparent'},
    }));
    return ['left','right'].map(side => {
      const ankle = kind==='starter' ? Number(markup.split('data-part="'+side+'-leg"')[1].split('translate(')[1].split(' ')[0])
        : Number(markup.split('data-part="foot-'+side+'" transform="matrix(')[1].split(' ')[4]);
      return frame.stageX!*1600+(ankle-500)*800/(kind==='starter'?1450:1000);
    });
  };
  for (const tick of [15,87]) {
    const delta=pos(tick).map((x,i)=>Math.abs(x-pos(tick-1)[i]));
    expect(Math.max(...delta)).toBeLessThan(21);
  }
  for(const [a,b] of [[15,18],[84,87]]) {
    expect(Math.min(...pos(a).map((x,i)=>Math.abs(x-pos(b)[i])))).toBeLessThan(.25);
  }
});
const still: FrameState = { expression: 'neutral', mouth: 'X', gesture: 'none', gestureProgress: 0, blink: false, bob: 0 };
it.each(SVG_RIG_VIEWS)('keeps knees and ankles aligned in %s, including mirrored playback', view => {
  for (const action of ['seated','crouch','jump'] as const) {
    const pose = (progress: number) => poseRig(pack, { view }, {
      ...still, body:{action,progress,durationMs:1200}, ...(action==='seated'?{stool:false}:{})
    });
    const rest = poseRig(pack, { view }, still);
    for (const side of ['left','right']) {
      const parts = pose(action === 'jump' ? .2 : .5);
      const joint = (name:string) => parts.find(p=>p.id === name+'-'+side)!.matrix;
      const foot = rest.find(p=>p.id==='foot-'+side)!.matrix;
      expect(joint('foot')[5]).toBeCloseTo(foot[5]);
      for (const flip of [1,-1]) {
        const facing = view === 'profile-left' ? -1 : view === 'profile-right' ? 1 : side==='left' ? -1 : 1;
        expect(Math.sign(flip*(joint('shin')[4]-joint('leg')[4]))).toBe(flip*facing);
      }
    }
  }
});
it.each(['walk','run','tiptoe'] as const)('starts and ends %s in stance, with stationary support and smooth 30fps steps', action => {
  for (const [travel, length, frames] of [[800,300,90],[880,463,84],[18,300,10],[0,463,9]]) {
    const footAt = (i:number) => steps({ ...still, travel, body:{action, progress:i/frames,durationMs:frames*1000/30} },length,40);
    for (const side of ['left','right'] as const) {
      for (const i of [0,frames]) {
        const step = footAt(i);
        expect(step[side].x).toBeCloseTo(0);
        expect(step[side].lift).toBeCloseTo(0);
        expect(step[side].pitch).toBeCloseTo(0);
        expect(step.drop).toBeCloseTo(0);
        expect(step.swing).toBeCloseTo(0);
      }
      const toe = (i:number) => {
        const f = footAt(i)[side];
        return i/frames*travel + f.x + 40*Math.cos(f.pitch*Math.PI/180);
      };
      for(let i=1;i<=frames;i++) {
        const a=footAt(i-1)[side], b=footAt(i)[side];
        if(a.planted && b.planted) expect(Math.abs(toe(i)-toe(i-1))).toBeLessThan(.25);
        expect(Math.abs(toe(i)-toe(i-1))).toBeLessThan(5*travel/frames+.25);
        expect(Math.abs(b.lift-a.lift)).toBeLessThan(length*.22);
      }
    }
    expect(footAt(1).left.planted).toBe(true);
    expect(['left','right'].some(side=>footAt(frames-1)[side as 'left'|'right'].planted)).toBe(true);
  }
});
it('returns to stance at the junction between consecutive walks', () => {
  const timeline:Timeline = {durationMs:2000,cues:[],lines:[],marks:{actions:[],expressions:[],body:[
    {state:'walk',fromX:.2,toX:.5,startMs:0,endMs:1000},
    {state:'walk',fromX:.5,toX:.8,startMs:1000,endMs:2000}
  ]}};
  const frame=frameAt(timeline,1000,0,.2);
  expect(frame.stageX).toBe(.5);
  const position=steps({...frame,travel:520},300,40);
  expect(position.left.x).toBeCloseTo(position.right.x);
});
