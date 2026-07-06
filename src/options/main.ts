import '@/styles/tokens.css';
import './options.css';
import { mount } from 'svelte';
import Options from './Options.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app not found in options page');

const app = mount(Options, { target });

export default app;
