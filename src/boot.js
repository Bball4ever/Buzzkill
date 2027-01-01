// Shows how loading is going, and says so when it fails.
const box = document.getElementById('loading'), bar = document.getElementById('loading-bar');
const progress = part => { bar.value = part; };

function failed(error) {
  console.error(error);
  box.replaceChildren();
  const say = (tag, text) => box.appendChild(Object.assign(document.createElement(tag), { textContent: text }));
  say('h1', 'Buzzkill');
  say('p', error.name === 'NoGraphics' ? "This browser can't draw 3D right now. Turn on hardware acceleration in its settings, or try another browser." : "The game couldn't load. Check your connection, then try again.").setAttribute('role', 'alert');
  Object.assign(say('button', 'Try again'), { type: 'button', className: 'main', onclick: () => location.reload() });
}
progress(0.1);
import('./main.js').then(async game => {
  await game.start(progress);
  progress(1);
  box.remove();
}).catch(failed);
