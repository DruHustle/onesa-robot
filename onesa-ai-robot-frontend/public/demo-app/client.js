/** The demo's only data source.
 *
 *  The build places byte-for-byte copies of the console modules in this folder. Their
 *  "./client.js" import therefore resolves to this file instead of the product client.
 *  There is no runtime switch: the console never loads this file, and the demo page
 *  never loads a console module that can reach the Robot API. The one request function
 *  is replaced here, and the demo page's own content policy refuses API connections.
 */
import { RobotClient as ProductClient } from "../client.js";
import { createSimulator } from "./simulator.js";

// One simulator for the whole tab: the inspection and humanoid panels share it.
const simulate = createSimulator();

export class RobotClient extends ProductClient {
  // The demo has no sign-in settings to ask for.
  identityConfig = undefined;
  approvalHint =
    "Review the steps and source context below, then tick the box and approve. The demo asks for no password.";
  async request(path, body) {
    return simulate(path, body);
  }
}
