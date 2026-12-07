import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, Clock, AlertCircle, Loader2, Calendar, User, Filter, ChevronLeft, ChevronRight, ArrowUpDown } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { ConfirmModal } from '@/components/ConfirmModal';
import { OT_TYPE_LABELS, type OvertimeType } from '@/lib/overtimeRules';

interface ProfileData {
  first_name: string;
  last_name: string;
  email: string;
  positions?: { name: string } | null;
}

interface OvertimeRequest {
  id: string;
  requested_by: ProfileData;
  level1_reviewer_profile?: ProfileData | null;
  level2_reviewer_profile?: ProfileData | null;
  overtime_date: string;
  start_time: string;
  end_time: string;
  total_hours: number;
  ot_type?: OvertimeType;
  meal_break_minutes?: number | null;
  night_diff_hours?: number | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  level1_status: 'pending' | 'approved' | 'rejected' | null;
  level2_status: 'pending' | 'approved' | 'rejected' | null;
  final_status: 'pending' | 'approved' | 'rejected' | null;
  level1_comment?: string | null;
  level2_comment?: string | null;
  requested_at: string;
  approved_at: string | null;
  level1_reviewed_at: string | null;
  level2_reviewed_at: string | null;
}

interface ConfirmationState {
  isOpen: boolean;
  requestId: string | null;
  action: 'approve' | 'reject' | null;
  level: 'level1' | 'level2' | null;
  employeeName: string;
  comment: string;
}

interface OvertimeRequestsViewProps {
  canApproveLevel1: boolean;
  canApproveLevel2: boolean;
}

const formatHoursMinutes = (totalHours: number): string => {
  const hours = Math.floor(totalHours);
  const minutes = Math.round((totalHours - hours) * 60);
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
};

const OvertimeRequestsView: React.FC<OvertimeRequestsViewProps> = ({
  canApproveLevel1,
  canApproveLevel2
}) => {
  const { user } = useAuth();
  const [requests, setRequests] = useState<OvertimeRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState>({
    isOpen: false,
    requestId: null,
    action: null,
    level: null,
    employeeName: '',
    comment: '',
  });
  const [selectedRequest, setSelectedRequest] = useState<OvertimeRequest | null>(null);
  const [showPendingModal, setShowPendingModal] = useState<boolean>(false);
  const [dateFilter, setDateFilter] = useState<string>('');
  const [employeeFilter, setEmployeeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage] = useState<number>(10);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Filtered requests based on date, employee, and status filters
  const filteredRequests = useMemo(() => {
    return requests.filter(request => {
      // Filter by date
      if (dateFilter && request.overtime_date !== dateFilter) {
        return false;
      }

      // Filter by employee (search by name or email)
      if (employeeFilter) {
        const searchTerm = employeeFilter.toLowerCase();
        const fullName = `${request.requested_by.first_name} ${request.requested_by.last_name}`.toLowerCase();
        const email = request.requested_by.email.toLowerCase();

        if (!fullName.includes(searchTerm) && !email.includes(searchTerm)) {
          return false;
        }
      }

      // Filter by status
      if (statusFilter && statusFilter !== 'all') {
        const relevantStatus = request.final_status || request.level1_status || 'pending';
        if (relevantStatus !== statusFilter) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      const dateA = new Date(a.requested_at).getTime();
      const dateB = new Date(b.requested_at).getTime();
      return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
    });
  }, [requests, dateFilter, employeeFilter, statusFilter, sortOrder]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredRequests.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedRequests = filteredRequests.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [dateFilter, employeeFilter, statusFilter]);

  useEffect(() => {
    // Fetch requests immediately since access is already verified by the page
    if (user?.id) {
      fetchRequests();
    }
  }, [user?.id]);

  const fetchRequests = async () => {
    // Keep loading true only on initial load if desired, or just rely on refreshing logic
    if (!requests.length) setIsLoading(true);
    try {
      const response = await fetch(`/api/admin/overtime-requests?userId=${user?.id}`);
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to fetch requests');
      }
      const result = await response.json();
      setRequests(result.data || []);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching overtime requests:', err);
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };


  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  const openConfirmation = (id: string, action: 'approve' | 'reject', level: 'level1' | 'level2') => {
    const request = requests.find(r => r.id === id);
    if (!request) return;

    setConfirmation({
      isOpen: true,
      requestId: id,
      action,
      level,
      employeeName: `${request.requested_by.first_name} ${request.requested_by.last_name}`,
      comment: '',
    });
  };

  const closeConfirmation = () => {
    setConfirmation({
      isOpen: false,
      requestId: null,
      action: null,
      level: null,
      employeeName: '',
      comment: '',
    });
  };

  const handleConfirmedAction = async () => {
    if (!confirmation.requestId || !confirmation.action || !confirmation.level) return;

    setProcessingId(confirmation.requestId);
    const currentAction = confirmation.action;
    const currentLevel = confirmation.level;
    const currentComment = confirmation.comment;
    closeConfirmation();

    try {
      const adminId = user?.id;

      const response = await fetch('/api/admin/update-overtime', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: confirmation.requestId,
          action: currentAction,
          adminId,
          level: currentLevel,
          comment: currentComment
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to update request');
      }

      // Refresh list
      await fetchRequests();

    } catch (err: any) {
      console.error(`Error ${currentAction}ing request at ${currentLevel}:`, err);
      setError(`Failed to ${currentAction} request: ${err.message}`);
      setTimeout(() => setError(null), 5000);
    } finally {
      setProcessingId(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'rejected':
        return 'bg-red-500/10 text-red-400 border-red-500/20';
      default:
        return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    }
  };

  // Show loading while fetching requests
  if (isLoading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-slate-400">Loading requests...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-4 text-red-400">
          <AlertCircle size={32} />
          <p>{error}</p>
          <button
            onClick={fetchRequests}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const getConfirmationConfig = () => {
    const levelText = confirmation.level === 'level1' ? 'Level 1' : 'Level 2';
    if (confirmation.action === 'approve') {
      return {
        title: `${levelText} Approve Overtime Request`,
        message: `Are you sure you want to ${levelText.toLowerCase()} approve the overtime request for ${confirmation.employeeName}?`,
        confirmText: `${levelText} Approve`,
        type: 'info' as const,
      };
    } else {
      return {
        title: `${levelText} Reject Overtime Request`,
        message: `Are you sure you want to ${levelText.toLowerCase()} reject the overtime request for ${confirmation.employeeName}?`,
        confirmText: `${levelText} Reject`,
        type: 'danger' as const,
      };
    }
  };

  return (
    <div className="space-y-6">
      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmation.isOpen}
        {...getConfirmationConfig()}
        onConfirm={handleConfirmedAction}
        onCancel={closeConfirmation}
      >
        <div className="mt-4">
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Comment {confirmation.action === 'reject' && <span className="text-red-400">*</span>}
          </label>
          <textarea
            value={confirmation.comment}
            onChange={(e) => setConfirmation({ ...confirmation, comment: e.target.value })}
            placeholder={`Add a comment for this ${confirmation.action === 'approve' ? 'approval' : 'rejection'}...`}
            className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
            rows={3}
          />
        </div>
      </ConfirmModal>

      {/* Detail View Modal */}
      {selectedRequest && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm transition-opacity z-[9999]"
          onClick={() => setSelectedRequest(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden transform transition-all animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-6 border-b border-slate-800 bg-slate-900">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-xl font-bold text-white">Overtime Request Details</h3>
                  <p className="text-slate-400 text-sm mt-1">
                    Submitted by {selectedRequest.requested_by.first_name} {selectedRequest.requested_by.last_name}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedRequest(null)}
                  className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
              {/* Employee Info */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Employee</label>
                  <p className="text-slate-200 mt-1">
                    {selectedRequest.requested_by.first_name} {selectedRequest.requested_by.last_name}
                  </p>
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Email</label>
                  <p className="text-slate-200 mt-1">{selectedRequest.requested_by.email}</p>
                </div>
              </div>

              {/* Date and Time */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Overtime Date</label>
                  <p className="text-slate-200 mt-1">
                    {new Date(selectedRequest.overtime_date).toLocaleDateString(undefined, {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </p>
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Time Period</label>
                  <p className="text-slate-200 mt-1">
                    {formatTime(selectedRequest.start_time)} - {formatTime(selectedRequest.end_time)}
                  </p>
                </div>
              </div>

              {/* Hours */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Total Hours</label>
                  <p className="text-slate-200 mt-1 font-mono text-lg font-bold">
                    {formatHoursMinutes(selectedRequest.total_hours)}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {OT_TYPE_LABELS[selectedRequest.ot_type || 'regular']}
                    {selectedRequest.meal_break_minutes ? ` · Meal break −${selectedRequest.meal_break_minutes} min` : ''}
                    {selectedRequest.night_diff_hours ? ` · Night diff ${Number(selectedRequest.night_diff_hours).toFixed(2)} h` : ''}
                  </p>
                </div>
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Requested At</label>
                  <p className="text-slate-200 mt-1">
                    {new Date(selectedRequest.requested_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Status Info */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Level 1 Status</label>
                  <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border mt-2 ${getStatusColor(selectedRequest.level1_status || 'pending')}`}>
                    {(selectedRequest.level1_status || 'pending').toUpperCase()}
                  </span>
                  {selectedRequest.level1_reviewed_at && (
                    <p className="text-xs text-slate-400 mt-1">
                      {new Date(selectedRequest.level1_reviewed_at).toLocaleString()}
                    </p>
                  )}
                </div>
                {canApproveLevel2 && (
                  <>
                    <div>
                      <label className="text-xs text-slate-500 uppercase font-medium">Level 2 Status</label>
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border mt-2 ${getStatusColor(selectedRequest.level2_status || 'pending')}`}>
                        {(selectedRequest.level2_status || 'pending').toUpperCase()}
                      </span>
                      {selectedRequest.level2_reviewed_at && (
                        <p className="text-xs text-slate-400 mt-1">
                          {new Date(selectedRequest.level2_reviewed_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="text-xs text-slate-500 uppercase font-medium">Final Status</label>
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border mt-2 ${getStatusColor(selectedRequest.final_status || 'pending')}`}>
                        {(selectedRequest.final_status || 'pending').toUpperCase()}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Reviewers */}
              {selectedRequest.level1_reviewer_profile && (
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Level 1 Reviewer</label>
                  <p className="text-slate-200 mt-1">
                    {selectedRequest.level1_reviewer_profile.first_name} {selectedRequest.level1_reviewer_profile.last_name}
                  </p>
                </div>
              )}
              {selectedRequest.level2_reviewer_profile && (
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Level 2 Reviewer</label>
                  <p className="text-slate-200 mt-1">
                    {selectedRequest.level2_reviewer_profile.first_name} {selectedRequest.level2_reviewer_profile.last_name}
                  </p>
                </div>
              )}

              {/* Comments */}
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-slate-500 uppercase font-medium">Reason for Overtime</label>
                  <p className="text-slate-200 mt-1 bg-slate-800/50 p-3 rounded-lg">
                    {selectedRequest.reason || <span className="text-slate-500 italic">No reason provided</span>}
                  </p>
                </div>
                {selectedRequest.level1_comment && (
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium">Level 1 Reviewer Comment</label>
                    <p className="text-slate-200 mt-1 bg-slate-800/50 p-3 rounded-lg">
                      {selectedRequest.level1_comment}
                    </p>
                  </div>
                )}
                {selectedRequest.level2_comment && (
                  <div>
                    <label className="text-xs text-slate-500 uppercase font-medium">Level 2 Reviewer Comment</label>
                    <p className="text-slate-200 mt-1 bg-slate-800/50 p-3 rounded-lg">
                      {selectedRequest.level2_comment}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 bg-slate-800/50 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setSelectedRequest(null)}
                className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Pending Requests Modal */}
      {showPendingModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm transition-opacity z-[9999]"
          onClick={() => setShowPendingModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 w-full max-w-7xl rounded-2xl shadow-2xl overflow-hidden transform transition-all animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="p-6 border-b border-slate-800 bg-slate-900 flex justify-between items-center shrink-0">
              <div>
                <h3 className="text-xl font-bold text-white">Pending Overtime Requests</h3>
                <p className="text-slate-400 text-sm mt-1">
                  {requests.filter(r => !r.final_status || r.final_status === 'pending').length} pending requests requiring action
                </p>
              </div>
              <button
                onClick={() => setShowPendingModal(false)}
                className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-400">
                  <thead className="bg-slate-950/50 text-slate-200 font-medium border-b border-slate-800 uppercase tracking-wider sticky top-0">
                    <tr>
                      <th className="px-6 py-4">Employee</th>
                      <th className="px-6 py-4">Date</th>
                      <th className="px-6 py-4">Time Period</th>
                      <th className="px-6 py-4">Hours</th>
                      <th className="px-6 py-4">Level 1 Status</th>
                      {canApproveLevel2 && <th className="px-6 py-4">Level 2 Status</th>}
                      <th className="px-6 py-4">Reason</th>
                      <th className="px-6 py-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {requests
                      .filter(r => !r.final_status || r.final_status === 'pending')
                      .sort((a, b) => new Date(b.requested_at).getTime() - new Date(a.requested_at).getTime())
                      .map((request) => {
                        const canLevel1Approve = canApproveLevel1 && (!request.level1_status || request.level1_status === 'pending');
                        const canLevel2Approve = canApproveLevel2 && request.level1_status === 'approved' && (!request.level2_status || request.level2_status === 'pending');
                        const showActions = canLevel1Approve || canLevel2Approve;

                        return (
                          <tr
                            key={request.id}
                            className="hover:bg-slate-800/30 transition-colors cursor-pointer"
                            onClick={() => {
                              setShowPendingModal(false);
                              setSelectedRequest(request);
                            }}
                          >
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold text-xs">
                                  {request.requested_by.first_name[0]}{request.requested_by.last_name[0]}
                                </div>
                                <div>
                                  <div className="font-medium text-slate-200">
                                    {request.requested_by.first_name} {request.requested_by.last_name}
                                  </div>
                                  {request.requested_by.positions && (
                                    <div className="text-xs text-slate-500">{request.requested_by.positions.name}</div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="font-medium text-slate-300">
                                {new Date(request.overtime_date).toLocaleDateString(undefined, {
                                  month: 'short', day: 'numeric', year: 'numeric'
                                })}
                              </div>
                              <div className="text-xs text-slate-500">
                                Requested: {new Date(request.requested_at).toLocaleDateString()}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-slate-300">
                              <div className="text-sm">
                                {formatTime(request.start_time)} - {formatTime(request.end_time)}
                              </div>
                            </td>
                            <td className="px-6 py-4 font-mono text-slate-300 font-semibold">
                              {formatHoursMinutes(request.total_hours)}
                              <div className="text-xs font-sans font-normal text-slate-500">{OT_TYPE_LABELS[request.ot_type || 'regular']}</div>
                            </td>
                            <td className="px-6 py-4">
                              {request.level1_status ? (
                                <div className="flex flex-col items-start gap-1">
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(request.level1_status)}`}>
                                    {request.level1_status.toUpperCase()}
                                  </span>
                                  {request.level1_reviewer_profile && (
                                    <span className="text-[10px] text-slate-400">
                                      by {request.level1_reviewer_profile.first_name} {request.level1_reviewer_profile.last_name}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border border-yellow-500/30 bg-yellow-500/10 text-yellow-400">
                                  PENDING
                                </span>
                              )}
                            </td>
                            {canApproveLevel2 && (
                              <td className="px-6 py-4">
                                {request.level2_status ? (
                                  <div className="flex flex-col items-start gap-1">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(request.level2_status)}`}>
                                      {request.level2_status.toUpperCase()}
                                    </span>
                                    {request.level2_reviewer_profile && (
                                      <span className="text-[10px] text-slate-400">
                                        by {request.level2_reviewer_profile.first_name} {request.level2_reviewer_profile.last_name}
                                      </span>
                                    )}
                                  </div>
                                ) : request.level1_status === 'approved' ? (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border border-yellow-500/30 bg-yellow-500/10 text-yellow-400">
                                    PENDING
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-600">-</span>
                                )}
                              </td>
                            )}
                            <td className="px-6 py-4 text-slate-300 max-w-xs">
                              <div className="text-xs truncate" title={request.reason}>
                                {request.reason || <span className="text-slate-500">-</span>}
                              </div>
                            </td>
                            <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                              {showActions ? (
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    onClick={() => {
                                      setShowPendingModal(false);
                                      openConfirmation(request.id, 'approve', canLevel1Approve ? 'level1' : 'level2');
                                    }}
                                    disabled={processingId !== null}
                                    className={`p-1.5 rounded-md bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors ${processingId !== null ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    title={`${canLevel1Approve ? 'Level 1' : 'Level 2'} Approve`}
                                  >
                                    {processingId === request.id ? (
                                      <Loader2 size={16} className="animate-spin" />
                                    ) : (
                                      <Check size={16} />
                                    )}
                                  </button>
                                  <button
                                    onClick={() => {
                                      setShowPendingModal(false);
                                      openConfirmation(request.id, 'reject', canLevel1Approve ? 'level1' : 'level2');
                                    }}
                                    disabled={processingId !== null}
                                    className={`p-1.5 rounded-md bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 transition-colors ${processingId !== null ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    title={`${canLevel1Approve ? 'Level 1' : 'Level 2'} Reject`}
                                  >
                                    <X size={16} />
                                  </button>
                                </div>
                              ) : (
                                <div className="text-center text-xs text-slate-600">-</div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    {requests.filter(r => !r.final_status || r.final_status === 'pending').length === 0 && (
                      <tr>
                        <td colSpan={canApproveLevel2 ? 8 : 7} className="px-6 py-12 text-center text-slate-500">
                          <Clock className="w-12 h-12 mx-auto mb-3 opacity-20" />
                          <p>No pending overtime requests</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-800/50 border-t border-slate-800 flex justify-end shrink-0">
              <button
                onClick={() => setShowPendingModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Error Toast */}
      {error && (
        <div className="fixed top-4 right-4 bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 animate-slide-in-right z-[10000]">
          <AlertCircle size={20} />
          <p>{error}</p>
          <button onClick={() => setError(null)} className="ml-2 hover:text-red-300">
            <X size={18} />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Overtime Requests</h2>
          <p className="text-slate-400 mt-1">Manage and review employee overtime submissions</p>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowPendingModal(true)}
            className="bg-slate-800 px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-700 hover:border-blue-500/50 transition-all cursor-pointer"
          >
            <span className="font-bold text-white">{filteredRequests.filter(r => !r.final_status || r.final_status === 'pending').length}</span> Pending Requests
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-slate-900 rounded-xl border border-slate-800 p-4">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-300">Filters</span>
          {(dateFilter || employeeFilter || statusFilter !== 'all') && (
            <button
              onClick={() => {
                setDateFilter('');
                setEmployeeFilter('');
                setStatusFilter('all');
              }}
              className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
            >
              Clear All
            </button>
          )}
          <button
            onClick={() => setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest')}
            className="ml-auto flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700 transition-colors whitespace-nowrap"
            title={`Sort by ${sortOrder === 'newest' ? 'oldest' : 'newest'} first`}
          >
            <ArrowUpDown size={14} />
            <span className="text-xs font-medium">{sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}</span>
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Date Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              <Calendar className="w-3 h-3 inline mr-1 text-white" />
              Filter by Date
            </label>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:brightness-200 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
            />
          </div>

          {/* Employee Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              <User className="w-3 h-3 inline mr-1 text-white" />
              Search Employee
            </label>
            <input
              type="text"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              placeholder="Search by name or email..."
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
          </div>

          {/* Status Filter */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              <Clock className="w-3 h-3 inline mr-1 text-white" />
              Filter by Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
        </div>
        {(dateFilter || employeeFilter || statusFilter !== 'all') && (
          <div className="mt-3 text-xs text-slate-400">
            Showing <span className="font-medium text-white">{filteredRequests.length}</span> of{' '}
            <span className="font-medium text-white">{requests.length}</span> requests
          </div>
        )}
      </div>

      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-400">
            <thead className="bg-slate-950/50 text-slate-200 font-medium border-b border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="px-6 py-4">Employee</th>
                <th className="px-6 py-4">Date</th>
                <th className="px-6 py-4">Time Period</th>
                <th className="px-6 py-4">Hours</th>
                <th className="px-6 py-4">Level 1 Status</th>
                {canApproveLevel2 && <th className="px-6 py-4">Level 2 Status</th>}
                {canApproveLevel2 && <th className="px-6 py-4">Final Status</th>}
                <th className="px-6 py-4">Reason</th>
                <th className="px-6 py-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {paginatedRequests.length === 0 ? (
                <tr>
                  <td colSpan={canApproveLevel2 ? 9 : 7} className="px-6 py-12 text-center text-slate-500">
                    <Clock className="w-12 h-12 mx-auto mb-3 opacity-20" />
                    <p>{requests.length === 0 ? 'No overtime requests found' : 'No requests match your filters'}</p>
                  </td>
                </tr>
              ) : (
                paginatedRequests.map((request) => {
                  // Determine what actions the current user can take
                  const canLevel1Approve = canApproveLevel1 && (!request.level1_status || request.level1_status === 'pending');
                  const canLevel2Approve = canApproveLevel2 && request.level1_status === 'approved' && (!request.level2_status || request.level2_status === 'pending');
                  const showActions = canLevel1Approve || canLevel2Approve;

                  return (
                  <tr
                    key={request.id}
                    className="hover:bg-slate-800/30 transition-colors cursor-pointer"
                    onClick={() => setSelectedRequest(request)}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold text-xs">
                          {request.requested_by.first_name[0]}{request.requested_by.last_name[0]}
                        </div>
                        <div>
                          <div className="font-medium text-slate-200">
                            {request.requested_by.first_name} {request.requested_by.last_name}
                          </div>
                          {request.requested_by.positions && (
                            <div className="text-xs text-slate-500">{request.requested_by.positions.name}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-300">
                        {new Date(request.overtime_date).toLocaleDateString(undefined, {
                          month: 'short', day: 'numeric', year: 'numeric'
                        })}
                      </div>
                      <div className="text-xs text-slate-500">
                        Requested: {new Date(request.requested_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-300">
                      <div className="text-sm">
                        {formatTime(request.start_time)} - {formatTime(request.end_time)}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-slate-300 font-semibold">
                      {formatHoursMinutes(request.total_hours)}
                      <div className="text-xs font-sans font-normal text-slate-500">{OT_TYPE_LABELS[request.ot_type || 'regular']}</div>
                    </td>
                    {/* Level 1 Status */}
                    <td className="px-6 py-4">
                      {request.level1_status ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(request.level1_status)}`}>
                            {request.level1_status.toUpperCase()}
                          </span>
                          {request.level1_reviewer_profile && (
                            <span className="text-[10px] text-slate-400">
                              by {request.level1_reviewer_profile.first_name} {request.level1_reviewer_profile.last_name}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">Pending</span>
                      )}
                    </td>
                    {/* Level 2 Status */}
                    {canApproveLevel2 && (
                      <td className="px-6 py-4">
                        {request.level2_status ? (
                          <div className="flex flex-col items-start gap-1">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(request.level2_status)}`}>
                              {request.level2_status.toUpperCase()}
                            </span>
                            {request.level2_reviewer_profile && (
                              <span className="text-[10px] text-slate-400">
                                by {request.level2_reviewer_profile.first_name} {request.level2_reviewer_profile.last_name}
                              </span>
                            )}
                          </div>
                        ) : request.level1_status === 'approved' ? (
                          <span className="text-xs text-slate-500">Pending</span>
                        ) : (
                          <span className="text-xs text-slate-600">-</span>
                        )}
                      </td>
                    )}
                    {/* Final Status */}
                    {canApproveLevel2 && (
                      <td className="px-6 py-4">
                        {request.final_status ? (
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(request.final_status)}`}>
                            {request.final_status.toUpperCase()}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Pending</span>
                        )}
                      </td>
                    )}
                    {/* Reason Column */}
                    <td className="px-6 py-4 text-slate-300 max-w-xs">
                      <div className="text-xs truncate" title={request.reason}>
                        {request.reason || <span className="text-slate-500">-</span>}
                      </div>
                    </td>
                    {/* Actions */}
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      {showActions ? (
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => openConfirmation(request.id, 'approve', canLevel1Approve ? 'level1' : 'level2')}
                            disabled={processingId !== null}
                            className={`p-1.5 rounded-md bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors ${processingId !== null ? 'opacity-50 cursor-not-allowed' : ''}`}
                            title={`${canLevel1Approve ? 'Level 1' : 'Level 2'} Approve`}
                          >
                            {processingId === request.id ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : (
                              <Check size={16} />
                            )}
                          </button>
                          <button
                            onClick={() => openConfirmation(request.id, 'reject', canLevel1Approve ? 'level1' : 'level2')}
                            disabled={processingId !== null}
                            className={`p-1.5 rounded-md bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 transition-colors ${processingId !== null ? 'opacity-50 cursor-not-allowed' : ''}`}
                            title={`${canLevel1Approve ? 'Level 1' : 'Level 2'} Reject`}
                          >
                            {processingId === request.id ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : (
                              <X size={16} />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500 text-center block">-</span>
                      )}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-800 pt-4">
          <div className="text-sm text-slate-400">
            Showing <span className="font-medium text-white">{startIndex + 1}</span> to{' '}
            <span className="font-medium text-white">{Math.min(endIndex, filteredRequests.length)}</span> of{' '}
            <span className="font-medium text-white">{filteredRequests.length}</span> results
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (currentPage <= 3) {
                  pageNum = i + 1;
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = currentPage - 2 + i;
                }

                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                      currentPage === pageNum
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default OvertimeRequestsView;
