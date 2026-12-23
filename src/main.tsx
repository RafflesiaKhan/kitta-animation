import { parseActions, replaceActions } from '../shared/actions';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Projects } from './Projects';
import { ScenePreview } from './ScenePreview';
import { Settings } from './Settings';
import './styles.css';

const query = new URLSearchParams(window.location.search);
const scene = query.get('scene');
// The Character Studio is the home page (/?character-studio still opens it); Projects is in beta at /?projects.
const page = scene ? <ScenePreview name={scene} /> : query.has('settings') ? <Settings /> : query.has('projects') ? <Projects /> : <App />;

// Resolve custom tags before parsing scripts or replaying a saved scene.
fetch('/api/actions').then(r=>r.json()).then(data=>replaceActions(parseActions(data.actions), data.removed))
  .catch(()=>console.warn('Action library unavailable. Using built-ins.'))
  .finally(()=>createRoot(document.getElementById('root')!).render(page));
