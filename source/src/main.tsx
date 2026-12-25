import { render } from 'preact';
import { App } from './app';
import { COUNTER } from './config';
import './style.css';

render(<App />, document.getElementById('app')!);

// One page-view count, only on the public site. It carries no user data.
if (location.hostname.endsWith('.github.io')) new Image().src = COUNTER;
