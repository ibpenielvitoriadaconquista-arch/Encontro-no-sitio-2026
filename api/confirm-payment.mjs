import {portal} from '../lib/portal.mjs';
export function POST(request) {
  return portal(request,'confirm');
}
