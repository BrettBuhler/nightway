import '@fontsource-variable/overpass';
import '@fontsource-variable/overpass-mono';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
