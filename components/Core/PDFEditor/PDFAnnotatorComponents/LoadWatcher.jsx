import { useEffect } from 'react';
import { useLoaderCapability } from '@embedpdf/plugin-loader/react';

/** Reports a PDF that could not be opened. */
const LoadWatcher = ({ onError }) => {
  const { provides: loader } = useLoaderCapability();
  useEffect(() => loader?.onLoaderEvent((event) => event.type === 'error' && onError()), [loader, onError]);
  return null;
};

export default LoadWatcher;
