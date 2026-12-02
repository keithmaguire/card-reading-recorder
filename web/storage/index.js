import { createLocalReadingStorage } from './local.js';

// The only saved-reading provider selection point. Access the browser lazily.
export const readingStorage = createLocalReadingStorage();
