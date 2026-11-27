import { spawnSync } from 'node:child_process';
import { DEFAULT_MODEL } from '../backend/config.js';
const model=process.env.OLLAMA_MODEL||DEFAULT_MODEL;
const check=spawnSync('ollama',['--version'],{stdio:'ignore'});
if(check.error||check.status!==0){console.error('Install and start Ollama from https://ollama.com/download, then run npm run setup:llm again.');process.exit(1);}
console.log(`Downloading the selected local model: ${model}`);
const result=spawnSync('ollama',['pull',model],{stdio:'inherit'});
if(result.error||result.status!==0)process.exit(1);
console.log('Model downloaded. Restart the app and check Settings.');
