import './style.css';
import { Match } from './game/match.js';

const app = document.getElementById('app');
const title = document.createElement('h1');
title.textContent = 'Buzzkill';
const line = document.createElement('p');
line.textContent = `The board is on its way. Rules engine ready: ${new Match('MLP').moves().length} opening moves.`;
app.append(title, line);
