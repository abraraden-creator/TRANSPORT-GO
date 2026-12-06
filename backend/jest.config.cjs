module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  clearMocks: true,
  testPathIgnorePatterns: ['/node_modules/', '/tests/integration/'],
};
