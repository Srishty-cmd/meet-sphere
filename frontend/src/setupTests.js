import '@testing-library/jest-dom';
import { TextDecoder, TextEncoder } from 'node:util';

// React Router uses these Web APIs, which jsdom does not provide.
globalThis.TextDecoder ??= TextDecoder;
globalThis.TextEncoder ??= TextEncoder;
