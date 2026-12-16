import { handleRequest } from '../server.js';

export default function apiHandler(req, res) {
  return handleRequest(req, res);
}
