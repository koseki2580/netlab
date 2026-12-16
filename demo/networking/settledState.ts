import { useEffect, useRef } from 'react';

/**
 * The last value seen while no packet was travelling (REQ-647): a lesson reads
 * its rows and results from this, so a send changes them only once its packet
 * has stopped on the diagram.
 */
export function useSettled<Value>(value: Value, inFlight: boolean): Value {
  const settled = useRef(value);
  useEffect(() => {
    if (!inFlight) settled.current = value;
  });
  return inFlight ? settled.current : value;
}
