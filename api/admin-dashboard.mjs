import {portal} from '../lib/portal.mjs';
export function GET(request) {
  return portal(request,'dashboard');
}
