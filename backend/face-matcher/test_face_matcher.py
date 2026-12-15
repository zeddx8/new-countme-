import unittest
import numpy as np

from face_matcher import check_pose_sequence, frames_match_identity, pose_matches


class LivenessSequenceTests(unittest.TestCase):
    def test_accepts_the_requested_left_then_right_motion(self):
        self.assertTrue(check_pose_sequence(0.0, -0.2, 0.2, "left", "right"))

    def test_accepts_the_requested_right_then_left_motion(self):
        self.assertTrue(check_pose_sequence(0.0, 0.2, -0.2, "right", "left"))

    def test_rejects_repeated_or_insufficient_motion(self):
        self.assertFalse(check_pose_sequence(0.0, -0.2, -0.1, "left", "right"))
        self.assertFalse(check_pose_sequence(0.0, -0.05, 0.05, "left", "right"))

    def test_rejects_an_off_center_start(self):
        self.assertFalse(check_pose_sequence(0.3, 0.1, 0.5, "left", "right"))

    def test_requires_the_same_identity_across_turn_frames(self):
        center = np.array([1.0, 0.0], dtype=np.float32)
        matching = np.array([0.95, 0.05], dtype=np.float32)
        different = np.array([0.0, 1.0], dtype=np.float32)
        self.assertTrue(frames_match_identity(center, matching, matching))
        self.assertFalse(frames_match_identity(center, matching, different))

    def test_detects_center_and_requested_turn_poses(self):
        self.assertTrue(pose_matches(0.1, "center"))
        self.assertTrue(pose_matches(-0.2, "left", 0.0))
        self.assertTrue(pose_matches(0.2, "right", 0.0))
        self.assertTrue(pose_matches(-0.05, "left", 0.2))
        self.assertFalse(pose_matches(0.2, "left", 0.0))


if __name__ == "__main__":
    unittest.main()
