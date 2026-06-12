/**
 * Exponential Backoff Utility
 * Retries failed operations with increasing delays
 */

/**
 * Execute a function with exponential backoff retry logic
 * @param {Function} fn - The async function to execute
 * @param {Object} options - Configuration options
 * @param {number} options.maxRetries - Maximum number of retries (default: 5)
 * @param {number} options.initialDelay - Initial delay in ms (default: 1000)
 * @param {number} options.maxDelay - Maximum delay in ms (default: 30000)
 * @param {Function} options.onRetry - Callback on retry (retryCount, delay, error)
 * @param {Function} options.shouldRetry - Function to determine if error is retryable
 * @returns {Promise<any>} - Result of the function
 */
export const withExponentialBackoff = async (fn, options = {}) => {
  const {
    maxRetries = 5,
    initialDelay = 1000,
    maxDelay = 30000,
    onRetry = null,
    shouldRetry = null
  } = options;

  let lastError;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // Check if we should retry this error
      if (shouldRetry && !shouldRetry(error)) {
        throw error;
      }
      
      // Check if this is the last attempt
      if (attempt === maxRetries) {
        throw error;
      }
      
      // Calculate delay with exponential backoff and jitter
      const baseDelay = Math.min(
        initialDelay * Math.pow(2, attempt),
        maxDelay
      );
      // Add random jitter (0-30%) to prevent thundering herd
      const jitter = baseDelay * 0.3 * Math.random();
      const delay = Math.floor(baseDelay + jitter);
      
      if (onRetry) {
        onRetry(attempt + 1, delay, error);
      }
      
      console.warn(`[ExponentialBackoff] Retry ${attempt + 1}/${maxRetries} after ${delay}ms:`, error.message);
      
      await sleep(delay);
    }
  }
  
  throw lastError;
};

/**
 * Simple sleep function
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Default retryable error checker for Firestore/Network operations
 */
export const isRetryableError = (error) => {
  if (!error) return false;
  
  const message = String(error.message || error).toLowerCase();
  const code = error.code || '';
  
  // Network errors
  const networkErrors = [
    'network',
    'connection',
    'timeout',
    'offline',
    'unavailable',
    'aborted',
    'cancelled',
    'retry',
    'econnreset',
    'econnrefused',
    'etimedout',
    'enotfound',
    'fetch',
    'cors'
  ];
  
  // Firebase specific retryable codes
  const retryableCodes = [
    'unavailable',
    'aborted',
    'cancelled',
    'deadline-exceeded',
    'resource-exhausted',
    'internal',
    'unauthenticated'
  ];
  
  // Check if error message contains network-related terms
  const hasNetworkError = networkErrors.some(term => message.includes(term));
  
  // Check if error code is retryable
  const hasRetryableCode = retryableCodes.some(c => 
    code.toLowerCase().includes(c) || message.includes(c)
  );
  
  // Check for transient IndexedDB errors
  const isIndexedDBError = message.includes('indexeddb') || 
                           message.includes('indexeddbtransactionerror') ||
                           message.includes('internal error opening backing store') ||
                           message.includes('transaction was aborted');
  
  // Rate limiting should use exponential backoff
  const isRateLimited = message.includes('rate limit') || 
                        message.includes('too many requests') ||
                        message.includes('quota exceeded') ||
                        code.includes('resource-exhausted');
  
  return hasNetworkError || hasRetryableCode || isIndexedDBError || isRateLimited;
};

/**
 * Wrap Firestore getDoc with exponential backoff
 */
export const getDocWithBackoff = async (docRef, options = {}) => {
  const { getDoc } = await import('firebase/firestore');
  
  return withExponentialBackoff(
    () => getDoc(docRef),
    {
      maxRetries: 5,
      initialDelay: 1000,
      shouldRetry: isRetryableError,
      onRetry: (attempt, delay, error) => {
        console.warn(`[Firestore] getDoc retry ${attempt} after ${delay}ms:`, error.message);
      },
      ...options
    }
  );
};

/**
 * Wrap Firestore setDoc with exponential backoff
 */
export const setDocWithBackoff = async (docRef, data, options = {}) => {
  const { setDoc } = await import('firebase/firestore');
  const { firestoreOptions, ...backoffOptions } = options;
  
  return withExponentialBackoff(
    () => setDoc(docRef, data, firestoreOptions),
    {
      maxRetries: 5,
      initialDelay: 1000,
      shouldRetry: isRetryableError,
      onRetry: (attempt, delay, error) => {
        console.warn(`[Firestore] setDoc retry ${attempt} after ${delay}ms:`, error.message);
      },
      ...backoffOptions
    }
  );
};

/**
 * Wrap Firestore updateDoc with exponential backoff
 */
export const updateDocWithBackoff = async (docRef, data, options = {}) => {
  const { updateDoc } = await import('firebase/firestore');
  
  return withExponentialBackoff(
    () => updateDoc(docRef, data),
    {
      maxRetries: 5,
      initialDelay: 1000,
      shouldRetry: isRetryableError,
      onRetry: (attempt, delay, error) => {
        console.warn(`[Firestore] updateDoc retry ${attempt} after ${delay}ms:`, error.message);
      },
      ...options
    }
  );
};

/**
 * Wrap Firestore getDocs with exponential backoff
 */
export const getDocsWithBackoff = async (query, options = {}) => {
  const { getDocs } = await import('firebase/firestore');
  
  return withExponentialBackoff(
    () => getDocs(query),
    {
      maxRetries: 5,
      initialDelay: 1000,
      shouldRetry: isRetryableError,
      onRetry: (attempt, delay, error) => {
        console.warn(`[Firestore] getDocs retry ${attempt} after ${delay}ms:`, error.message);
      },
      ...options
    }
  );
};

/**
 * Wrap fetch with exponential backoff
 */
export const fetchWithBackoff = async (url, fetchOptions = {}, backoffOptions = {}) => {
  return withExponentialBackoff(
    () => {
      return fetch(url, fetchOptions).then(response => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        return response;
      });
    },
    {
      maxRetries: 3,
      initialDelay: 1000,
      shouldRetry: (error) => {
        const message = String(error.message || error).toLowerCase();
        // Don't retry 4xx client errors (except 429 rate limit)
        if (message.includes('http 4') && !message.includes('429')) {
          return false;
        }
        return isRetryableError(error);
      },
      onRetry: (attempt, delay, error) => {
        console.warn(`[Fetch] Retry ${attempt} after ${delay}ms for ${url}:`, error.message);
      },
      ...backoffOptions
    }
  );
};

/**
 * Create a circuit breaker that stops retrying after consecutive failures
 */
export const createCircuitBreaker = (options = {}) => {
  const {
    failureThreshold = 5,
    recoveryTimeout = 30000,
    onOpen = null,
    onClose = null
  } = options;
  
  let failures = 0;
  let lastFailureTime = null;
  let state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
  
  return {
    async execute(fn) {
      // Check if we should attempt recovery
      if (state === 'OPEN') {
        const timeSinceLastFailure = Date.now() - lastFailureTime;
        if (timeSinceLastFailure >= recoveryTimeout) {
          state = 'HALF_OPEN';
          console.log('[CircuitBreaker] Entering HALF_OPEN state for recovery test');
        } else {
          throw new Error(`Circuit breaker is OPEN. Retry after ${recoveryTimeout}ms`);
        }
      }
      
      try {
        const result = await fn();
        
        // Success - reset circuit
        if (state === 'HALF_OPEN') {
          state = 'CLOSED';
          failures = 0;
          if (onClose) onClose();
          console.log('[CircuitBreaker] Circuit CLOSED - service recovered');
        }
        
        return result;
      } catch (error) {
        failures++;
        lastFailureTime = Date.now();
        
        if (failures >= failureThreshold) {
          state = 'OPEN';
          if (onOpen) onOpen(error);
          console.error(`[CircuitBreaker] Circuit OPEN after ${failures} failures`);
        }
        
        throw error;
      }
    },
    
    getState() {
      return state;
    },
    
    getFailures() {
      return failures;
    },
    
    reset() {
      failures = 0;
      lastFailureTime = null;
      state = 'CLOSED';
    }
  };
};

export default {
  withExponentialBackoff,
  isRetryableError,
  getDocWithBackoff,
  setDocWithBackoff,
  updateDocWithBackoff,
  getDocsWithBackoff,
  fetchWithBackoff,
  createCircuitBreaker
};
