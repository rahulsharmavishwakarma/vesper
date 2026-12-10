import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { initializeAppearance } from './lib/appearance';

const disposeAppearance = initializeAppearance();
if (import.meta.hot) import.meta.hot.dispose(disposeAppearance);

// `toggle` does not bubble, so one capturing listener serves every disclosure.
document.addEventListener(
  'toggle',
  (event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement)) return;
    if (!details.open) return details.removeAttribute('data-revealing');
    details.setAttribute('data-revealing', '');
    setTimeout(() => details.removeAttribute('data-revealing'), 400);
  },
  true,
);

const target = document.getElementById('app');

if (!target) {
  throw new Error('The application mount element is missing.');
}

const app = mount(App, { target });

export default app;
