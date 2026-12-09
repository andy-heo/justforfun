import { courseImage } from './course-art.js';
import { courses } from './courses.js';
import './lobby.css';

export function createLobby(ctx) {
  const preview = document.createElement('figure');
  preview.className = 'kart-course-preview pixel-ui pixel-panel';
  const image = document.createElement('img');
  image.alt = '';
  const caption = document.createElement('figcaption');
  const title = document.createElement('strong'), summary = document.createElement('span');
  caption.append(title,summary);
  preview.append(image,caption);
  ctx.root.append(preview);

  function update(options) {
    const key = Object.hasOwn(courses,options.track) ? options.track : 'mesa';
    const { name, summary:description } = courses[key];
    image.src = courseImage(key);
    title.textContent = name;
    summary.textContent = description;
  }

  update(ctx.options);
  const unsubscribe = ctx.onOptions((options,changed) => {
    if (changed === 'track') update(options);
  });
  return { dispose() { unsubscribe(); preview.remove(); } };
}
