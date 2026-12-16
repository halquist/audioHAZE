import React from "react";
import { useSelector } from "react-redux";
import IndividualComment from "./IndividualComment";

import './CommentDisplay.css';

const CommentDisplay = () => {

  const songComments = useSelector(state => state.comment.commentList);

  const numSongComments = songComments.length

  return(
    <div id='commentContainer'>
      <div className='displayTitle displayComments'>{numSongComments} Comments</div>
      {songComments.map((comment) => {
        return (
        <IndividualComment comment={comment} key={comment.id} />
        )
      })}
    </div>
  )

}

export default CommentDisplay;
