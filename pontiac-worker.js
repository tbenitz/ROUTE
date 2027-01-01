import { sampler, buffers } from './pontiac-fields.js?v=3'
let env
self.onmessage = ({ data: { data, job } }) => {
  if (data) {
    env = sampler(data)
    return
  }
  const result = buffers(env, job)
  self.postMessage({ id: job.id, result }, result ? Object.values(result).map((a) => a.buffer) : [])
}
