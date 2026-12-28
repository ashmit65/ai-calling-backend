import { WorkflowsService } from './workflows.service';

describe('WorkflowsService', () => {
  const service = new WorkflowsService();

  it('explains booking without claiming it happened', () => {
    const result = service.handle('I want to book an appointment');
    expect(result.status).toBe('pending');
    expect(result.message).toBe("I can't book appointments here. Please contact customer care.");
    expect(result.message).not.toMatch(/confirmed|will receive/i);
  });

  it('explains cancellation without claiming it happened', () => {
    const result = service.handle('cancel my appointment');
    expect(result.status).toBe('pending');
    expect(result.message).toContain('contact customer care');
    expect(result.message).not.toMatch(/received|confirmation will/i);
  });
});
