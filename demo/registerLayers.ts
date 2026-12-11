// The simulation engine's layer plugins: device types, forwarders and routing
// protocols, registered by importing them (L1 → L7). Every page but the gallery
// simulates, so main.tsx loads this module alongside each of those pages; the
// home page does not (REQ-566).
import '../src/layers/l1-physical/index';
import '../src/layers/l2-datalink/index';
import '../src/layers/l3-network/index';
import '../src/layers/l4-transport/index';
import '../src/layers/l7-application/index';
