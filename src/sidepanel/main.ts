import '@/styles/tokens.css';
import './sidepanel.css';
import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app not found in side panel');

const app = mount(App, { target });

export default app;
