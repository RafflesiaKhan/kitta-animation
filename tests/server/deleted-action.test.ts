import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { ActionJobs } from '../../server/action-jobs';
import { loadActionLibrary } from '../../server/actions';
import { validateExport } from '../../server/validate';
import { replaceActions } from '../../shared/actions';
import { parsePerformance, performanceTracks } from '../../shared/performance';
import { frameAt } from '../../shared/timeline';
import { STARTERS } from '../../shared/character/starters';

it('skips a deleted move after library restart, without accepting malformed timelines or arbitrary names', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kitta-deleted-'));
  const send = vi.fn().mockResolvedValueOnce({ input: { tracks: [
    { part: 'arm-right', keys: [{ at: 0 }, { at: 1, rotate: -70 }] },
  ] }, usage: {cost: 0} }).mockResolvedValueOnce({input:{done:true}, usage:{cost:0}});
  try {
    const jobs = new ActionJobs(root, () => ({provider:'openai',model:'mock',send}));
    const job = jobs.start({ label:'Signal', prompt:'Raise an arm', play:'once', duration:1 });
    await vi.waitFor(() => expect(job.status).toBe('preview'));
    jobs.approve(job.id);
    const cast = [{ id:'m',name:'Mina',x:.5,scale:1,groundY:1,flip:false }];
    const script = '[Mina] [ac: signal] Here!';
    const timeline = performanceTracks(cast, parsePerformance(script,cast), [{startMs:0,endMs:1500}],1500,[],false).tracks[0];
    const request = {character:STARTERS.kit,timeline,format:{aspect:'16:9',transparent:false}};
    expect(frameAt(timeline, 500).gesture).toBe('signal');
    jobs.remove(job.id);
    replaceActions([]);
    loadActionLibrary(root);
    expect(validateExport(request)).toBeTruthy();
    expect(frameAt(timeline, 500).gesture).toBe('none');
    expect(() => parsePerformance(script, cast)).not.toThrow();
    expect(() => parsePerformance(script.replace('signal','typo'),cast)).toThrow();
    const mark = timeline.marks!.actions[0];
    for (const bad of [[mark,mark],[{...mark,endMs:2000}],[{...mark,startMs:-1}],[{...mark,gesture:'typo'}]]) {
      expect(validateExport({...request,timeline:{...timeline,marks:{...timeline.marks,actions:bad}}})).toBeNull();
    }
  } finally { replaceActions([]); rmSync(root,{recursive:true,force:true}); }
});
