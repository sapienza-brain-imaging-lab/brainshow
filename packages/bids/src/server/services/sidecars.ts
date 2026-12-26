import type { Params } from 'feathers'
import type { Metadata } from '../../shared'
import type { ScanService } from './scans'

/**
 * Only the contents of the JSON sidecars of a scan, with the same ID: viewers
 * download them together with the image
 */
export class SidecarService {
  constructor(private readonly scans: ScanService) {}

  get(id: string, params: Params = {}): Promise<Metadata> {
    return this.scans.getInfo(id, params)
  }
}
