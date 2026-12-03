import { useEffect, useState } from 'react';
import type { SvgRigCharacter } from '../shared/svg-rig';
import { RIG_RUNNING_STAGES, type RigJob, type RigModel } from '../shared/svg-rig-job';
import type { ImageProvider } from '../shared/types';
import * as api from './api';

/** The reference-made SVG characters, jobs, drawing models and painters, shared by the app and projects. */
export interface RigCharacters {
  characters: SvgRigCharacter[];
  jobs: RigJob[];
  models: RigModel[];
  painters: ImageProvider[];
  addSample: () => Promise<SvgRigCharacter>;
  create: (input: api.CreateRigInput) => Promise<void>;
  job: (id: string, action: 'cancel' | 'resume' | 'discard') => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** `onMade` gets a finished character (its job just completed), so the caller can select it. */
export function useRigCharacters(onMade?: (c: SvgRigCharacter) => void): RigCharacters {
  const [characters, setCharacters] = useState<SvgRigCharacter[]>([]);
  const [jobs, setJobs] = useState<RigJob[]>([]);
  const [options, setOptions] = useState<{ models: RigModel[]; painters: ImageProvider[] }>({ models: [], painters: [] });
  useEffect(() => {
    Promise.resolve(api.listRigCharacters()).then((l) => setCharacters(l ?? []), () => {});
    Promise.resolve(api.listRigJobs()).then((l) => setJobs(l ?? []), () => {});
    Promise.resolve(api.listRigModels()).then((l) => {
      if (l) setOptions({ models: l.models ?? [], painters: l.painters ?? [] });
    }, () => {});
  }, []);

  async function complete({ id, name }: RigJob) {
    setJobs((js) => js.filter((job) => job.id !== id));
    const refreshed = (await api.listRigCharacters().catch(() => undefined)) ?? [];
    const made: SvgRigCharacter = refreshed.find((c) => c.id === id) ?? { kind: 'svg-rig', id, name, packVersion: 1 };
    setCharacters((current) => {
      const library = new Map(current.map((c) => [c.id, c]));
      for (const character of refreshed) library.set(character.id, character);
      if (!library.has(id)) library.set(id, made);
      return [...library.values()];
    });
    onMade?.(made);
  }

  // While a job runs, ask about it every few seconds; a finished one leaves the list and joins the library.
  const running = jobs.filter((j) => RIG_RUNNING_STAGES.includes(j.stage)).map((j) => j.id).join(',');
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(async () => {
      for (const id of running.split(',')) {
        const job = await api.getRigJob(id).catch(() => null);
        if (!job) continue;
        if (job.stage === 'done') {
          await complete(job);
        } else setJobs((js) => js.map((x) => (x.id === id ? job : x)));
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [running]);

  return {
    characters, jobs, ...options,
    async addSample() {
      const c = await api.addRigSample();
      setCharacters((l) => [...l.filter((x) => x.id !== c.id), c]);
      return c;
    },
    async create(input) {
      const job = await api.startRigJob(input);
      setJobs((js) => [job, ...js]);
    },
    async job(id, action) {
      if (action === 'discard') {
        await api.discardRigJob(id);
        setJobs((js) => js.filter((x) => x.id !== id));
        return;
      }
      const job = await (action === 'cancel' ? api.cancelRigJob(id) : api.resumeRigJob(id));
      if (job.stage === 'done') await complete(job);
      else setJobs((js) => js.map((x) => (x.id === id ? job : x)));
    },
    async remove(id) {
      await api.deleteRigCharacter(id);
      setCharacters((l) => l.filter((x) => x.id !== id));
    },
  };
}
