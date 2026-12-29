export const hostedDemo = process.env.HOSTED_DEMO === 'true';
export const demoLabel = hostedDemo ? 'Demonstration environment' : 'Local demo';
export const startupNotice = 'The demo may take about a minute to start after a period of inactivity.';
