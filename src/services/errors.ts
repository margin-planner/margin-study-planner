/** Where data-layer failures are reported (main.tsx points this at a toast). */
let handler: (error: unknown) => void = error => console.error(error)

export const setErrorHandler = (fn: (error: unknown) => void) => { handler = fn }
export const reportError = (error: unknown) => handler(error)
