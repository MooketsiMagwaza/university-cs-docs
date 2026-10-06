// Usage: node --experimental-transform-types --import ./scripts/ts-loader/register.mjs <script>
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);
