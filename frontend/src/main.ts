import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { restrictContextMenu } from './app/shared/context-menu';

// No browser context menu, so the window behaves like a desktop app.
document.addEventListener('contextmenu', restrictContextMenu);

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
