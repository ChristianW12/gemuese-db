import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { installDesktopBehaviors } from './app/shared/desktop-behavior';

// Suppress browser behaviors so the window feels like a native desktop app.
installDesktopBehaviors();

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
